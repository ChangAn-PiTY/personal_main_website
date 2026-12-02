'use strict';
/* Local UI and file workflows for the v22 calculation engine. */
var LabUX = (() => {
  const clone = value => JSON.parse(JSON.stringify(value));
  const cleanName = name => String(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 100) || '实验';
  let imageDatabase;
  let imageWriteQueue = Promise.resolve();
  let exportPreferences = {width:1600, height:1000, format:'png', theme:'color',edition:'editorial'};
  let undoImport;

  function button(text, action, primary = false) {
    const el = h('button', 'btn ' + (primary ? 'primary' : 'secondary') + ' small', text);
    el.type = 'button';
    el.addEventListener('click', action);
    return el;
  }
  function labeled(text, input) {
    const label = h('label', null, text);
    label.append(input);
    return label;
  }
  function select(options, value) {
    const el = document.createElement('select');
    options.forEach(([v,t]) => el.add(new Option(t,v)));
    el.value = String(value);
    return el;
  }
  function dialog(title) {
    const el = h('dialog', 'ux-dialog');
    const head = h('header');
    const heading = h('h3', null, title);
    heading.id = 'dialog-' + Date.now();
    el.setAttribute('aria-labelledby', heading.id);
    head.append(heading, button('关闭', () => el.close()));
    const body = h('div', 'dialog-body');
    el.append(head, body);
    document.body.append(el);
    el.addEventListener('close', () => el.remove(), {once:true});
    el.showModal();
    return {el,body};
  }
  function invalidate() {
    if (!$('#report').hidden) {
      $('#report').hidden = true;
      lastModel = null;
      disposeCharts();
    }
    const state = $('#data-status');
    if (state) state.textContent = demoFlag ? (currentExp?.blankStart?'当前使用示例记录 · 清空后可从空表录入实测值':'当前载入示例数据 · 请换成实际测量读数后生成报告') : (currentExp?.blankStart?'按报告册录入实测值，填全后可生成报告。':'数据已修改 · 生成报告后可查看处理过程与图表');
  }
  function persist() {
    clearTimeout(saveTimer);
    if (!currentExp) return;
    try {
      localStorage.setItem('labwb.inputs.' + currentExp.id, JSON.stringify(currentValues));
      localStorage.setItem('labwb.demo.' + currentExp.id, JSON.stringify(demoFlag));
      const state = $('#save-state');
      if (state) state.textContent = '输入已保存在此浏览器';
    } catch {
      const state = $('#save-state');
      if (state) state.textContent = '浏览器存储不可用，请导出项目备份';
    }
  }
  function parseDelimited(text) {
    text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const first = text.split('\n').find(line => line.trim()) || '';
    const delimiter = first.includes('\t') ? '\t' : first.includes(';') ? ';' : ',';
    const rows = [], row = [];
    let cell = '', quoted = false;
    for (let i=0; i<text.length; i++) {
      const ch = text[i];
      if (ch === '"') {
        if (quoted && text[i+1] === '"') { cell += '"'; i++; }
        else quoted = !quoted;
      } else if (!quoted && (ch === delimiter || ch === '\n')) {
        row.push(cell); cell = '';
        if (ch === '\n') { rows.push(row.splice(0)); }
      } else cell += ch;
    }
    if (quoted) throw new Error('引号未闭合，请检查 CSV 文件。');
    row.push(cell); rows.push(row);
    return rows.filter(r => r.some(c => String(c).trim() !== ''));
  }
  function numeric(value) {
    const str = String(value).trim().replace(/−/g, '-');
    if (!str || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(str)) throw new Error('需要有效数值');
    const n = Number(str);
    if (!Number.isFinite(n)) throw new Error('数值超出范围');
    return n;
  }
  function previewTable(parent, headers, rows) {
    parent.replaceChildren();
    const table = h('table'), head = h('tr');
    headers.forEach(x => head.append(h('th', null, String(x))));
    const thead = h('thead'); thead.append(head); table.append(thead);
    const tbody = h('tbody');
    rows.slice(0, 12).forEach(row => {
      const tr = h('tr'); row.forEach(c => tr.append(h('td',null,String(c ?? '')))); tbody.append(tr);
    });
    table.append(tbody); parent.append(table);
  }
  function rememberUndo() {
    undoImport = {exp:currentExp.id, values:clone(currentValues), demo:demoFlag};
  }
  function undo() {
    if (!undoImport || undoImport.exp !== currentExp.id) return;
    currentValues = undoImport.values; demoFlag = undoImport.demo; undoImport = null;
    renderForm(currentExp,currentValues); persist(); toast('已撤销导入');
  }
  function openImport(initialText = '', fieldKey = '') {
    if (!currentExp) return;
    const targetExp = currentExp;
    const d = dialog('导入测量数据');
    d.body.append(h('p',null,'支持 Excel、CSV、TSV、项目 JSON，也可以直接粘贴 Excel 单元格。先选目标表和对应列，预览通过后再写入。'));
    const file = document.createElement('input'); file.type='file'; file.accept='.xlsx,.xls,.csv,.tsv,.txt,.json'; file.hidden=true;
    const zone = h('div','drop-zone','拖入数据文件，或点击选择文件'); zone.tabIndex=0; zone.setAttribute('role','button');
    zone.onclick=()=>file.click(); zone.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();file.click();}};
    zone.ondragover=e=>{e.preventDefault();zone.classList.add('dragover');}; zone.ondragleave=()=>zone.classList.remove('dragover');
    zone.ondrop=e=>{e.preventDefault();zone.classList.remove('dragover');if(e.dataTransfer.files[0])load(e.dataTransfer.files[0]);};
    file.onchange=()=>{if(file.files[0])load(file.files[0]);};
    const text = h('textarea'); text.rows=5; text.placeholder='x\ty\n1\t2.1\n2\t4.2'; text.value=initialText; text.setAttribute('aria-label','粘贴表格数据');
    const controls = h('div','controls');
    const fields = targetExp.fields.filter(f=>f.type==='table');
    const target = select(fields.map(f=>[f.key,mixedToPlain(f.label)]),fieldKey||fields[0].key);
    const sheet = select([], ''); sheet.hidden=true;
    const header = document.createElement('input'); header.type='checkbox'; header.checked=true;
    const headerLabel=labeled('首行是列名', header); headerLabel.className='check';
    const mode=select([['replace','替换目标表'],['append','追加到末尾']], 'replace');
    controls.append(labeled('写入哪张表',target),labeled('写入方式',mode),headerLabel,sheet);
    const maps=h('div','controls'), preview=h('div','preview-table'), message=h('p'); message.setAttribute('role','status');
    const apply=button('确认写入',applyRows,true); apply.disabled=true;
    d.body.append(zone,file,text,controls,maps,preview,message,apply);
    let workbook, raw=[], pending=[], sequence=0;
    async function load(f) {
      const ticket=++sequence; apply.disabled=true;
      try {
        if (/\.json$/i.test(f.name)) {
          const obj=JSON.parse(await f.text());
          if(ticket!==sequence||!d.el.open)return;
          validateProject(obj); d.el.close(); await projectPreview(obj); return;
        }
        if (/\.xlsx?$/i.test(f.name)) {
          const data=await f.arrayBuffer(); if(ticket!==sequence||!d.el.open)return;
          workbook=XLSX.read(data,{type:'array'});
          sheet.replaceChildren(); workbook.SheetNames.forEach(n=>sheet.add(new Option(n,n))); sheet.hidden=false;
          readSheet();
        } else {
          const data=await f.text();if(ticket!==sequence||!d.el.open)return;
          text.value=data; workbook=null; sheet.hidden=true; update();
        }
      } catch(e) { message.textContent='读取失败 · '+e.message;message.className='ux-error';apply.disabled=true; }
    }
    function readSheet() {
      const rows=XLSX.utils.sheet_to_json(workbook.Sheets[sheet.value],{header:1,raw:true,defval:''});
      text.value=rows.map(row=>row.map(c=>'"'+String(c).replace(/"/g,'""')+'"').join('\t')).join('\n'); update();
    }
    function update() {
      try {
        raw=parseDelimited(text.value); const field=fields.find(f=>f.key===target.value);
        mode.querySelector('[value="append"]').disabled=!field.dynamic;
        if(!field.dynamic)mode.value='replace';
        maps.replaceChildren();
        const width=raw.reduce((maximum,row)=>Math.max(maximum,row.length),0);
        field.cols.forEach((c,index)=>{
          const options=Array.from({length:width},(_,i)=>[String(i),header.checked?String(raw[0]?.[i]||'列 '+(i+1)):'列 '+(i+1)]);
          const sel=select(options,String(index)); sel.dataset.column=index; sel.onchange=validate;
          maps.append(labeled(mixedToPlain(c.label)+(c.unit?' / '+c.unit:''),sel));
        }); validate();
      } catch(e) { message.className='ux-error';message.textContent=e.message;apply.disabled=true; }
    }
    function validate() {
      apply.disabled=true;pending=[];
      const field=fields.find(f=>f.key===target.value);
      try {
        const indexes=Array.from(maps.querySelectorAll('select')).map(s=>Number(s.value));
        if(indexes.length!==field.cols.length||Array.from(maps.querySelectorAll('select')).some(s=>s.value===''))throw new Error('列数不足，请补齐数据或重新选择对应列。');
        if(new Set(indexes).size!==indexes.length)throw new Error('不同测量列请对应不同的来源列。');
        const rows=raw.slice(header.checked?1:0);
        if(!rows.length)throw new Error('粘贴数据或选择文件后，会在这里显示预览。');
        pending=rows.map((r,ri)=>indexes.map((ci,j)=>{
          try {
            const n=numeric(r[ci]??'');
            if((field.min!=null&&n<field.min)||(field.max!=null&&n>field.max))throw new Error('数值超出范围');
            return n;
          } catch(e) {throw new Error('第 '+(ri+(header.checked?2:1))+' 行，'+mixedToPlain(field.cols[j].label)+' · '+e.message);}
        }));
        if(!field.dynamic&&pending.length!==field.def.length)throw new Error('此表需要 '+field.def.length+' 行，当前有 '+pending.length+' 行。请调整来源数据。');
        field.checkRows?.(pending);
        previewTable(preview,field.cols.map(c=>mixedToPlain(c.label)+(c.unit?' / '+c.unit:'')),pending);
        message.className='ux-success';message.textContent=pending.length+' 行通过检查 · 预览前 12 行 · '+(mode.value==='append'?'追加数据':'替换目标表，可撤销');
        apply.disabled=false;
      } catch(e) {message.className='ux-error';message.textContent=e.message;preview.replaceChildren();}
    }
    function applyRows() {
      if(currentExp!==targetExp){message.textContent='当前实验已切换，请重新打开导入。';return;}
      rememberUndo();
      currentValues[target.value]=mode.value==='append'?currentValues[target.value].concat(pending):pending;
      if(!currentExp.blankStart)demoFlag=false;
      renderForm(currentExp,currentValues);persist();d.el.close();
      toast('已写入 '+pending.length+' 行',{label:'撤销',fn:undo});
    }
    target.onchange=update;header.onchange=update;mode.onchange=validate;sheet.onchange=readSheet;text.oninput=update;
    if(initialText){const first=parseDelimited(initialText)[0]||[];header.checked=first.some(x=>{try{numeric(x);return false;}catch{return true;}});}
    update();
  }
  function csvCell(value) {
    let str=String(value??'');
    if (/^[=+@]/.test(str)||(/^[-]/.test(str)&&!Number.isFinite(Number(str)))) str="'"+str;
    return '"'+str.replace(/"/g,'""')+'"';
  }
  function exportTable(field, template=false) {
    const head=field.cols.map(c=>mixedToPlain(c.label)+(c.unit?' / '+c.unit:''));
    const rows=template?Array.from({length:field.dynamic?3:field.def.length},()=>field.cols.map(()=>'')):currentValues[field.key];
    const csv=[head,...rows].map(r=>r.map(csvCell).join(',')).join('\r\n');
    downloadBlob(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}),cleanName(currentExp.name+'-'+field.key+(template?'-模板':''))+'.csv');
  }
  function exportWorkbook() {
    const wb=XLSX.utils.book_new();
    const parameters=currentExp.fields.filter(f=>f.type!=='table').map(f=>[mixedToPlain(f.label),currentValues[f.key],f.unit||'']);
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['参数','值','单位'],...parameters]),'实验参数');
    currentExp.fields.filter(f=>f.type==='table').forEach(f=>{
      const rows=[f.cols.map(c=>mixedToPlain(c.label)+(c.unit?' / '+c.unit:'')),...currentValues[f.key]];
      XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),f.key.slice(0,31));
    });
    if(currentExp.workbookSheets){
      let sheets=[];
      try{sheets=currentExp.workbookSheets(currentValues);}catch(error){toast('已保留原始录入。'+error.message);}
      sheets.forEach(([name,rows])=>XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),name));
      XLSX.utils.sheet_add_aoa(wb.Sheets['实验参数'],[['数据来源',demoFlag?'示例数据':'用户录入'] ],{origin:-1});
    }
    downloadBlob(new Blob([XLSX.write(wb,{type:'array',bookType:'xlsx'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),cleanName(currentExp.name)+'-数据.xlsx');
  }
  function database() {
    if(!imageDatabase)imageDatabase=new Promise((resolve,reject)=>{
      const request=indexedDB.open('labwb.media.v23',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('images');
      request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
    });
    return imageDatabase;
  }
  async function readImages(id) {
    await imageWriteQueue;
    const db=await database();
    return new Promise((resolve,reject)=>{
      const req=db.transaction('images').objectStore('images').get(id);
      req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error);
    });
  }
  function writeImages(id, images) {
    const operation=imageWriteQueue.then(async()=>{
      const db=await database();
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('images','readwrite');tx.objectStore('images').put(images,id);
        tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('保存已中断'));
      });
    });
    imageWriteQueue=operation.catch(()=>{});
    return operation;
  }
  function validateProject(obj) {
    if(!obj||obj.app!=='labwb'||!EXPERIMENTS.some(e=>e.id===obj.exp))throw new Error('请选择工作台导出的项目 JSON。');
    const exp=EXPERIMENTS.find(e=>e.id===obj.exp);
    if(!obj.values||typeof obj.values!=='object')throw new Error('项目缺少实验数据。');
    const values={};
    for(const f of exp.fields){
      const value=obj.values[f.key]??defaultsFrom(exp)[f.key];
      if(f.type==='table'){
        if(!Array.isArray(value)||(!f.dynamic&&value.length!==f.def.length))throw new Error('项目表格结构不匹配 · '+f.key);
        values[f.key]=value.map(row=>{
          if(!Array.isArray(row)||row.length!==f.cols.length)throw new Error('项目列数不匹配 · '+f.key);
          return row.map(c=>c===''||c===null?'':numeric(c));
        });
      }else{
        if(!['string','number'].includes(typeof value))throw new Error('参数格式无效 · '+f.key);
        if(f.type==='select'&&!f.options.some(o=>String(o.v)===String(value)))throw new Error('选项无效 · '+f.key);
        if(f.type!=='text'&&f.type!=='select'&&value!=='')numeric(value);
        values[f.key]=value;
      }
    }
    const prefs={P:'0.683',k:2,uDigits:2,tCorr:true,fsize:'std',...(obj.settings||{})};
    if(!['0.683','0.95'].includes(String(prefs.P))||![1,2,3].includes(Number(prefs.k))||![1,2].includes(Number(prefs.uDigits))||typeof prefs.tCorr!=='boolean'||!['std','lg','xl'].includes(prefs.fsize))throw new Error('项目处理设置无效。');
    const images=obj.images||[];
    if(!Array.isArray(images)||images.some(i=>!i||typeof i.name!=='string'||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(i.data)||![0,90,180,270].includes(i.rotation||0)))throw new Error('项目图片格式无效。');
    const meta={};for(const key of ['cls','name','sid','date'])meta[key]=String(obj.meta?.[key]||'');
    return {exp,values,prefs,images,meta};
  }
  async function projectPreview(obj) {
    const validated=validateProject(obj),d=dialog('恢复实验项目');
    d.body.append(h('p',null,'实验 · '+validated.exp.name),h('p',null,'恢复原始数据、处理设置'+(obj.meta?'、报告信息':'')+(obj.images?'和 '+validated.images.length+' 张图片':'')+'。确认后替换该实验的当前输入。'));
    const status=h('p');d.body.append(status);
    const apply=button('恢复这个项目',async()=>{
      apply.disabled=true;
      try {
        if(obj.images)await writeImages(obj.exp,validated.images);
        LabUX.persist();currentExp=null;
        store.set('labwb.inputs.'+obj.exp,validated.values);
        store.set('labwb.demo.'+obj.exp,!!obj.demo);
        settings=validated.prefs;saveSettings();syncSettingsUI();
        if(obj.meta){store.set('labwb.meta',validated.meta);$('#meta-card')?.remove();buildMetaCard();}
        if(location.hash==='#/exp/'+obj.exp){openExp(obj.exp);Workspace.show('data');}else location.hash='#/exp/'+obj.exp;
        d.el.close();toast('项目已恢复，请核对后生成报告');
      }catch(e){status.textContent='恢复失败 · '+e.message;status.className='ux-error';apply.disabled=false;}
    },true);d.body.append(apply);
  }
  async function backupProject() {
    if(!currentExp)return;
    const id=currentExp.id;
    const obj={app:'labwb',version:23,exp:id,name:currentExp.name,exportedAt:new Date().toISOString(),values:clone(currentValues),settings:clone(settings),meta:loadMeta(),demo:demoFlag};
    try{obj.images=await readImages(id);}catch(e){toast('图片存储读取失败，项目备份已停止 · '+e.message);return;}
    downloadBlob(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}),cleanName(obj.name)+'-项目.json');
    toast('已发起项目下载，包含数据、设置与图片');
  }
  async function imageManager(container) {
    if(!currentExp)return;
    const id=currentExp.id,d=container?{el:container,body:container}:dialog('实验图片');
    const requestToken=String(Date.now())+id;
    if(container){container.replaceChildren();container.dataset.request=requestToken;}
    const status=h('p',null,'导入测量记录、仪器照片或报告书图片。原图保存在本机浏览器，导出项目可一起备份。图片内容可对照录入数据。');status.setAttribute('role','status');
    const file=document.createElement('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';file.multiple=true;file.hidden=true;
    const drop=h('div','drop-zone','拖入图片、在这里粘贴截图，或点击选择 PNG / JPG / WebP');drop.tabIndex=0;drop.setAttribute('role','button');drop.onclick=()=>file.click();
    drop.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();file.click();}};
    const grid=h('div','image-grid');d.body.append(status,drop,file,grid);
    let images=[];let busy=false;
    try{images=await readImages(id);}catch(e){status.textContent='图片存储不可用 · '+e.message;return;}
    if(container&&container.dataset.request!==requestToken)return;
    async function save(next) {await writeImages(id,next);images=next;if(currentExp?.id===id&&!$('#report').hidden)await reportImages();render();}
    async function add(files) {
      if(busy)return;busy=true;drop.classList.add('ux-busy');
      try{
        const additions=[];
        for(const f of files){
          if(!['image/png','image/jpeg','image/webp'].includes(f.type))throw new Error('请选择 PNG、JPG 或 WebP 图片。');
          const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(f);});
          const image=new Image();image.src=data;await image.decode();
          additions.push({name:f.name||'粘贴的图片.png',data,rotation:0,include:false,width:image.naturalWidth,height:image.naturalHeight});
        }
        await save(images.concat(additions));status.textContent='已保存 '+additions.length+' 张原图。勾选「加入报告」后可随报告打印。';
      }catch(e){status.textContent='导入失败 · '+e.message;status.className='ux-error';}
      finally{busy=false;drop.classList.remove('ux-busy');}
    }
    async function change(action){if(busy)return;busy=true;try{await action();}catch(e){status.textContent='保存失败 · '+e.message;status.className='ux-error';}finally{busy=false;}}
    function render() {
      grid.replaceChildren();
      if(!images.length){grid.append(h('p',null,'尚未添加图片'));return;}
      images.forEach((item,index)=>{
        const card=h('div','image-card'),img=new Image();img.src=item.data;img.alt=item.name;if(item.rotation)rotatedImage(item).then(src=>img.src=src).catch(()=>{});
        img.onclick=()=>{
          const view=dialog(item.name);const big=new Image();big.src=item.data;rotatedImage(item).then(src=>big.src=src).catch(()=>{});big.alt=item.name;big.style.cssText='max-width:100%;display:block;margin:auto;';
          view.body.append(big);const zoom=select([['100','适应窗口'],['150','放大 1.5 倍'],['200','放大 2 倍']],'100');
          zoom.onchange=()=>{big.style.maxWidth=zoom.value+'%';big.style.width=zoom.value+'%';};view.body.prepend(labeled('查看比例',zoom));
        };
        const include=document.createElement('input');include.type='checkbox';include.checked=!!item.include;
        include.onchange=()=>change(async()=>{const next=clone(images);next[index].include=include.checked;await save(next);});
        const label=labeled('加入报告',include);label.className='check';
        const acts=h('div','controls');
        acts.append(button('旋转',()=>change(async()=>{const next=clone(images);next[index].rotation=(item.rotation+90)%360;await save(next);})),button('导出原图',()=>downloadBlob(chartBlob(item.data),cleanName(item.name))),button('移除',()=>change(async()=>{const before=images.slice();await save(images.filter((_,i)=>i!==index));toast('已移除图片',{label:'撤销',fn:()=>change(()=>save(before))});})));
        card.append(img,h('p',null,item.name),label,acts);grid.append(card);
      });
    }
    file.onchange=()=>add(Array.from(file.files));
    drop.ondragover=e=>{e.preventDefault();drop.classList.add('dragover');};drop.ondragleave=()=>drop.classList.remove('dragover');
    drop.ondrop=e=>{e.preventDefault();drop.classList.remove('dragover');add(Array.from(e.dataTransfer.files));};
    if(container){container.tabIndex=-1;container.focus({preventScroll:true});}
    d.el.onpaste=e=>{const files=Array.from(e.clipboardData.files);if(files.length){e.preventDefault();add(files);}};
    render();
  }
  async function rotatedImage(item) {
    if(!item.rotation)return item.data;
    const image=new Image();image.src=item.data;await image.decode();
    const canvas=document.createElement('canvas');const sideways=item.rotation%180!==0;
    canvas.width=sideways?image.naturalHeight:image.naturalWidth;canvas.height=sideways?image.naturalWidth:image.naturalHeight;
    const ctx=canvas.getContext('2d');ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(item.rotation*Math.PI/180);ctx.drawImage(image,-image.naturalWidth/2,-image.naturalHeight/2);
    return canvas.toDataURL('image/png');
  }
  async function reportImages() {
    const id=currentExp?.id,model=lastModel;if(!id||!model)return;
    try{
      const images=await readImages(id);
      const section=h('section','rsection');section.id='report-attachments';section.append(h('h4','rsection-title','实验图片'));
      const grid=h('div','report-images');section.append(grid);
      for(const item of images.filter(i=>i.include)){
        const fig=h('figure'),img=new Image();img.src=await rotatedImage(item);img.alt=item.name;fig.append(img,h('figcaption',null,item.name));grid.append(fig);
      }
      if(currentExp?.id!==id||lastModel!==model)return;
      $('#report-attachments')?.remove();if(grid.childElementCount)$('#report').append(section);
    }catch(e){toast('报告图片读取失败 · '+e.message);}
  }
  function chartStyle(option, mono=false, exporting=false, width=900) {
    const opt=echarts.util.clone(option);
    const scope=String(opt.backgroundColor||'').startsWith('#0');
    opt.animation=false;
    const narrow=width<530;
    opt.backgroundColor=mono?'#ffffff':'#faf9f5';
    opt.color=mono?['#262626','#707070','#969696','#4e4e4e']:['#353a38','#876d5c','#657b77','#9a9690'];
    opt.textStyle={...(opt.textStyle||{}),fontFamily:'Arial, Microsoft YaHei, sans-serif',color:'#273445',fontSize:13};
    const titles=Array.isArray(opt.title)?opt.title:[opt.title];
    titles.filter(Boolean).forEach(t=>{
      t.left=narrow?10:24;t.top=14;t.itemGap=6;
      t.textStyle={fontFamily:'Georgia, SimSun, serif',fontSize:narrow?16:21,fontWeight:500,color:'#303532',width:width-(narrow?28:60),overflow:'break'};
      t.subtextStyle={fontSize:narrow?10:12,color:'#62645e',lineHeight:15,width:width-40,overflow:'break'};
    });
    const grid=Array.isArray(opt.grid)?opt.grid:[opt.grid||{}];
    const hasLegend=opt.legend&&opt.legend.show!==false;
    grid.forEach(g=>Object.assign(g,{left:narrow?61:79,right:narrow?17:35,top:scope?118:hasLegend?109:90,bottom:narrow?59:64,containLabel:false}));opt.grid=grid;
    if(opt.legend){const legends=Array.isArray(opt.legend)?opt.legend:[opt.legend];legends.forEach(l=>Object.assign(l,{type:'scroll',top:73,bottom:undefined,left:narrow?10:24,right:10,itemWidth:18,itemHeight:6,textStyle:{color:'#52574f',fontSize:11}}));}
    ['xAxis','yAxis'].forEach(key=>{
      const axes=Array.isArray(opt[key])?opt[key]:[opt[key]];
      axes.filter(Boolean).forEach(a=>{
        a.nameLocation='middle';a.nameGap=key==='xAxis'?36:narrow?44:55;a.nameTextStyle={color:'#424640',fontSize:12};
        a.axisLine={show:true,lineStyle:{color:'#8792a2',width:1}};a.axisTick={show:true,lineStyle:{color:'#8792a2'}};
        a.axisLabel={...(a.axisLabel||{}),color:'#536175',fontSize:11,hideOverlap:true};
        if(a.type==='value')a.axisLabel.formatter=value=>String(Number(Number(value).toPrecision(6)));
        a.splitLine={show:key==='yAxis',lineStyle:{color:'#dbdbd3',type:'solid',width:.6}};
        if(a.type==='value')a.splitNumber=narrow?4:6;
      });
    });
    (opt.series||[]).forEach((s,i)=>{
      s.animation=false;
      if(s.type==='scatter'){s.symbolSize=6;s.label={...(s.label||{}),show:false};}
      if(s.type==='line'&&!scope){s.smooth=false;s.lineStyle={...(s.lineStyle||{}),width:1.6};}
      const color=opt.color[i%opt.color.length];
      s.itemStyle={...s.itemStyle,color};s.lineStyle={...s.lineStyle,color,width:1.55,type:i%2?'dashed':'solid',shadowBlur:0};
      if(s.type==='bar'){s.itemStyle.borderRadius=0;s.barMaxWidth=34;if(opt.yAxis.type==='value')opt.yAxis.scale=false;}
      if(s.markLine){s.markLine.lineStyle={...s.markLine.lineStyle,color:'#82796e',type:'dashed',width:1};s.markLine.label={...s.markLine.label,color:'#645b51'};}
      if(s.markPoint)s.markPoint.itemStyle={...s.markPoint.itemStyle,color:'#746c60'};
    });
    if(scope&&opt.graphic)opt.graphic.forEach(g=>{g.left=narrow?12:25;delete g.right;g.top=69;g.style={...g.style,fill:'#555c56',fontSize:11,lineHeight:14};});
    return opt;
  }
  function chartEntries() {
    return (lastModel?.sections||[]).flatMap(s=>s.type==='chart'?[s]:s.type==='charts'?s.items:[]);
  }
  function chartVector(option, prefs) {
    const logicalWidth=900,logicalHeight=logicalWidth*prefs.height/prefs.width;
    const host=h('div');host.style.cssText='position:fixed;left:-20000px;top:0;width:'+logicalWidth+'px;height:'+logicalHeight+'px';document.body.append(host);
    const chart=echarts.init(host,null,{renderer:'svg',width:logicalWidth,height:logicalHeight});
    try{
      const opt=prefs.edition==='classic'?echarts.util.clone(option):chartStyle(option,prefs.theme==='mono',true,logicalWidth);
      opt.animation=false;chart.setOption(opt);
      const documentSVG=new DOMParser().parseFromString(chart.renderToSVGString(),'image/svg+xml');
      const root=documentSVG.documentElement;root.setAttribute('viewBox','0 0 '+logicalWidth+' '+logicalHeight);root.setAttribute('width',prefs.width);root.setAttribute('height',prefs.height);
      return root;
    }finally{chart.dispose();host.remove();}
  }
  function preparePrintCharts(){
    const entries=chartEntries();
    document.querySelectorAll('#report .chart-container').forEach((node,index)=>{
      node.parentElement.querySelector('.print-chart')?.remove();
      if(!entries[index])return;
      const svg=chartVector(entries[index].option,{width:900,height:480,edition:'editorial',theme:'color'});
      svg.setAttribute('class','print-chart');node.after(document.importNode(svg,true));
    });
  }
  async function chartFile(option,prefs) {
      const svg=new XMLSerializer().serializeToString(chartVector(option,prefs));
      if(prefs.format==='svg')return new Blob([svg],{type:'image/svg+xml;charset=utf-8'});
      const svgURL=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
      try{
        const image=new Image();image.src=svgURL;await image.decode();
        const canvas=document.createElement('canvas');canvas.width=prefs.width;canvas.height=prefs.height;
        const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0);
        return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('浏览器无法编码图片')),prefs.format==='jpg'?'image/jpeg':'image/png',.95));
      }finally{URL.revokeObjectURL(svgURL);}
  }
  function openChartExport(id, name, all=false) {
    if(Workspace.ready&&Workspace.active!=='charts')Workspace.show('charts',true);
    const entries=chartEntries();if(!entries.length){toast('请先生成带图表的报告');return;}
    const index=Number(String(id||'chart-0').replace('chart-',''))||0;
    const entry=entries[index]||entries[0];const d=dialog(all?'批量导出图表':'导出图表');
    const controls=h('div','controls');
    const size=select([['1600x1000','报告插图 · 1600 × 1000'],['2400x1500','高清打印 · 2400 × 1500'],['1920x1080','演示宽屏 · 1920 × 1080']],exportPreferences.width+'x'+exportPreferences.height);
    const format=select([['png','PNG 无损图片'],['svg','SVG 矢量图'],['jpg','JPG 图片']],exportPreferences.format);
    const theme=select([['color','简约彩色'],['mono','黑白打印']],exportPreferences.theme);
    const edition=select([['editorial','演示版 · 编辑式排版'],['classic','经典版 · v22 原貌']],exportPreferences.edition);
    controls.append(labeled('图表版本',edition),labeled('输出尺寸',size),labeled('文件格式',format),labeled('配色',theme));
    const preview=h('div','export-preview'),img=new Image();img.alt='导出预览';preview.append(img);
    const status=h('p');status.setAttribute('role','status');
    const actions=h('div','controls');const save=button(all?'下载图表 ZIP':'下载图片',saveExport,true);
    const copy=button('复制图片',async()=>{
      try{if(!navigator.clipboard?.write||!window.ClipboardItem)throw new Error('此浏览器不支持复制图片，请下载后使用');const blob=await chartFile(entry.option,{...exportPreferences,format:'png'});await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);status.textContent='图片已复制';}catch(e){status.textContent=e.message;}
    });
    actions.append(save);if(!all)actions.append(copy);
    const progress=h('progress','export-progress');progress.hidden=true;progress.setAttribute('aria-label','图表打包进度');
    d.body.append(controls,preview,progress,status,actions);let objectURL,ticket=0,blob;
    d.el.addEventListener('close',()=>{ticket++;if(objectURL)URL.revokeObjectURL(objectURL);});
    async function update(){
      const seq=++ticket;save.disabled=true;progress.hidden=true;preview.setAttribute('aria-busy','true');
      theme.parentNode.hidden=edition.value==='classic';
      const [width,height]=size.value.split('x').map(Number);exportPreferences={width,height,format:format.value,theme:theme.value,edition:edition.value};
      try{
        const next=await chartFile(entry.option,{...exportPreferences});if(seq!==ticket)return;
        blob=next;if(objectURL)URL.revokeObjectURL(objectURL);objectURL=URL.createObjectURL(blob);img.src=objectURL;
        status.textContent=width+' × '+height+' px · '+(blob.size/1024).toFixed(0)+' KB'+(all?' · 共 '+entries.length+' 张，预览第一张':'');save.disabled=false;
      }catch(e){if(seq===ticket)status.textContent='生成失败 · '+e.message;}
      finally{if(seq===ticket)preview.setAttribute('aria-busy','false');}
    }
    async function saveExport(){
      save.disabled=true;
      const selectors=[edition,size,format,theme];selectors.forEach(control=>control.disabled=true);
      const prefs={...exportPreferences};
      try{
        if(all){
          const zip=new JSZip();
          progress.max=entries.length+1;progress.value=0;progress.hidden=false;
          for(let i=0;i<entries.length;i++){
            status.textContent='正在生成 '+(i+1)+' / '+entries.length;
            zip.file(String(i+1).padStart(2,'0')+'-'+cleanName(entries[i].exportName||'图表')+'.'+prefs.format,await chartFile(entries[i].option,prefs));
            if(!d.el.open)return;
            progress.value=i+1;
          }
          status.textContent='正在打包 ZIP…';
          const archive=await zip.generateAsync({type:'blob'});if(!d.el.open)return;
          progress.value=progress.max;downloadBlob(archive,cleanName(currentExp.name)+(prefs.edition==='classic'?'-经典版':'-演示版')+'-图表.zip');
        }else downloadBlob(blob,cleanName(name||entry.exportName||'图表')+(prefs.edition==='classic'?'-经典版':'-演示版')+'.'+prefs.format);
        status.textContent='已发起下载，请在浏览器下载列表查看。';
      }catch(e){status.textContent='导出失败 · '+e.message;}finally{save.disabled=false;selectors.forEach(control=>control.disabled=false);}
    }
    edition.onchange=update;size.onchange=update;format.onchange=update;theme.onchange=update;update();
  }
  function install() {
    $('.topnav .brand').setAttribute('aria-label','物理实验工作台首页');
    $('.topnav .brand').append(h('span','brand-short','实验台'));
    $('.hero-eyebrow').textContent='实验数据 · 本地处理';
    $('.hero h1').textContent='物理实验工作台';
    $('.hero p').textContent='整理原始数据，检查计算过程，输出适合报告的图表。支持表格粘贴、Excel 导入与项目备份。';
    $('.hero-visual').innerHTML='<div class="workflow-note"><strong>导入与核对</strong><p>粘贴表格，预览列与单位</p><strong>计算与检查</strong><p>保留公式、代入过程和不确定度</p><strong>出图与归档</strong><p>矢量图、高清图片和完整项目</p></div>';
    $('.site-footer span').textContent='物理实验数据处理工作台 v25 · 本地计算与存储';
    if(new URLSearchParams(location.search).has('portfolio')){
      const back=h('a','portfolio-return','← 返回项目目录');back.href='../index.html';$('.site-footer').append(back);
    }
    const tools=h('div','workspace-tools');tools.id='workspace-tools';
    tools.append(button('导入数据',()=>openImport()),button('导出 Excel',exportWorkbook),button('保存项目',backupProject),button('实验图片',imageManager));
    const state=h('span','save-state','输入自动保存在此浏览器');state.id='save-state';tools.append(state);
    $('.settings-strip').before(tools);
    const status=h('div','data-status');status.id='data-status';$('#exp-form').before(status);
    $('#btn-run').textContent='生成报告与图表 →';
    $('#exp-form').addEventListener('input',invalidate);
    window.addEventListener('pagehide',persist);
    document.addEventListener('keydown',e=>{if(e.key==='Escape')closeDrawer();});
    invalidate();
  }
  return {button,openImport,exportTable,exportWorkbook,backupProject,imageManager,chartStyle,openChartExport,reportImages,install,persist,invalidate,parseDelimited,numeric,validateProject,chartFile,preparePrintCharts};
})();

// Existing entry points call the same upgraded workflows.
exportChart = (id,name) => LabUX.openChartExport(id,name);
exportAllCharts = () => LabUX.openChartExport('chart-0','',true);
exportData = () => LabUX.backupProject();
saveInputsSoon = function(){ clearTimeout(saveTimer);saveTimer=setTimeout(LabUX.persist,400); };
const originalRenderForm=renderForm;
renderForm=function(exp,values){
  LabUX.invalidate();originalRenderForm(exp,values);
  document.querySelectorAll('[data-key]').forEach(input=>{input.id='field-'+input.dataset.key;input.parentNode.querySelector('label')?.setAttribute('for',input.id);});
  exp.fields.filter(f=>f.type==='table').forEach(field=>{
    const inputs=$('#exp-form').querySelectorAll('[data-tkey="'+field.key+'"]');
    inputs.forEach(input=>input.setAttribute('aria-label',mixedToPlain(field.label)+' 第 '+(Number(input.dataset.r)+1)+' 行 '+mixedToPlain(field.cols[Number(input.dataset.c)].label)));
    const table=inputs[0]?.closest('table');if(!table)return;
    const tools=h('div','table-tools');
    tools.append(LabUX.button('导入此表',()=>LabUX.openImport('',field.key)),LabUX.button('导出 CSV',()=>LabUX.exportTable(field)),LabUX.button('空白模板',()=>LabUX.exportTable(field,true)),h('span',null,'支持从 Excel 复制多行后粘贴到表格'));
    table.parentNode.before(tools);
    table.addEventListener('paste',e=>{
      const text=e.clipboardData.getData('text/plain');
      if(/[\t\n]/.test(text.trim())){e.preventDefault();LabUX.openImport(text,field.key);}
    });
  });
};
const originalOpenExp=openExp;
openExp=function(id){if(currentExp)LabUX.persist();originalOpenExp(id);demoFlag=store.get('labwb.demo.'+id,demoFlag);LabUX.invalidate();};
const originalReport=renderReport;
renderReport=function(model,demo){
  originalReport(model,demo);
  const jump=h('nav','report-jump');jump.setAttribute('aria-label','报告章节');
  $('#report').querySelectorAll('.rsection').forEach((section,i)=>{
    section.id='report-section-'+i;
    jump.append(LabUX.button(section.querySelector('h4').textContent,()=>section.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth',block:'start'})));
  });
  $('#report .report-head').after(jump);
  const modify=Array.from($('#report .report-toolbar').querySelectorAll('button')).find(b=>b.textContent==='返回修改数据');
  if(modify)modify.onclick=()=>Workspace.go('data');
  document.querySelectorAll('.chart-actions button').forEach(b=>b.textContent='导出图片 / 矢量图');
  const status=$('#data-status');if(status)status.textContent=demo?'示例报告 · 仅用于核对输入格式':'报告已更新 · 图表可单独导出或打包下载';
  LabUX.reportImages();
};
const originalCards=renderCards;
renderCards=function(){originalCards();document.querySelectorAll('.exp-card').forEach(card=>{card.tabIndex=0;card.setAttribute('role','link');card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();card.click();}};});};
EXPERIMENTS.sort((a,b)=>Number(CALIB[b.id]==='ok')-Number(CALIB[a.id]==='ok'));
document.addEventListener('DOMContentLoaded',LabUX.install);
