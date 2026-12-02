'use strict';
var Workspace = (()=>{
  let ready=false, dock, glass, active='data', currentGroup='', figures=[];
  const names={data:'数据录入',settings:'处理设置',images:'实验图片',report:'计算报告',charts:'图表导出'};
  function go(page){location.hash='#/exp/'+currentExp.id+'/'+page;}
  function disposeFigures(){figures.forEach(chart=>chart.dispose());figures=[];}
  function groupTabs(){
    if(!ready)return;
    const tabs=$('#measure-tabs');tabs.replaceChildren();
    const fields=Array.from($('#exp-form').children);
    if(!fields.some(f=>f.querySelector('legend')?.textContent===currentGroup))currentGroup=fields[0]?.querySelector('legend')?.textContent||'';
    function choose(name){currentGroup=name;fields.forEach(f=>f.hidden=f.querySelector('legend')?.textContent!==name);Array.from(tabs.children).forEach(b=>{b.classList.toggle('active',b.textContent===name);b.setAttribute('aria-selected',String(b.textContent===name));});}
    fields.forEach(f=>{const name=f.querySelector('legend')?.textContent||'数据';const b=LabUX.button(name,()=>choose(name));b.setAttribute('role','tab');tabs.append(b);});choose(currentGroup);
  }
  function renderFigures(){
    disposeFigures();const host=$('#figure-grid');host.replaceChildren();
    const entries=(lastModel?.sections||[]).flatMap(s=>s.type==='chart'?[s]:s.type==='charts'?s.items:[]);
    $('#figure-empty').hidden=!!entries.length;$('#zip-charts').hidden=!entries.length;
    $('#figure-empty h3').textContent=lastModel?'本实验以计算表和结果表达为主':'先生成报告，再导出图表';
    $('#figure-empty p').textContent=lastModel?'可前往计算报告打印或保存 PDF。':'录入完成后生成报告，图表会集中显示在这里。';
    entries.forEach((item,i)=>{
      const card=h('article','figure-card');const title=h('h3');title.textContent=item.exportName||'实验图表';const canvas=h('div','figure-canvas');
      const chartTitle=Array.isArray(item.option.title)?item.option.title[0]:item.option.title;
      if(!chartTitle?.text)card.append(title);
      card.setAttribute('aria-label',title.textContent);
      card.append(canvas,LabUX.button('导出图片 / SVG',()=>LabUX.openChartExport('chart-'+i,item.exportName)));host.append(card);
      const chart=echarts.init(canvas,null,{renderer:'svg'});chart.setOption(LabUX.chartStyle(item.option,false,false,canvas.clientWidth));figures.push(chart);
    });
  }
  function show(page,updateURL=false){
    if(!ready)return;
    active=names[page]?page:'data';
    document.body.dataset.workspacePage=active;
    document.body.dataset.experiment=currentExp?.id||'';
    $('#page-settings .page-description').textContent=currentExp===Kelvin.exp?'电阻不确定度按教材的仪器等级合成。可在数据录入中核对两台仪器的等级。':'按实验讲义核对仪器参数、置信概率和不确定度设置。报告信息可留空。';
    document.querySelectorAll('.workspace-page').forEach(el=>el.hidden=el.dataset.page!==active);
    dock?.setValue(active);
    if(active==='images')LabUX.imageManager($('#page-images'));
    if(active==='charts')renderFigures();else disposeFigures();
    if(active==='report'){$('#report-empty').hidden=!!lastModel;requestAnimationFrame(()=>chartInstances.forEach(chart=>chart.resize()));}
    if(active==='data')groupTabs();
    if(updateURL)history.replaceState(null,'','#/exp/'+currentExp.id+'/'+active);
    window.scrollTo({top:0,behavior:'instant'});
  }
  function setup(){
    const exp=$('#view-exp');const stage=h('div','workspace-nav-stage');stage.id='workspace-navigation';$('.exp-top').after(stage);
    Object.keys(names).forEach(key=>{const page=h('section','workspace-page '+key+'-page');page.id='page-'+key;page.dataset.page=key;page.hidden=key!=='data';exp.append(page);});
    const data=$('#page-data');const measure=h('div','measure-layout');const tabs=h('nav','measure-tabs');tabs.id='measure-tabs';tabs.setAttribute('aria-label','数据分组');tabs.setAttribute('role','tablist');measure.append(tabs,$('#exp-form'));
    data.append($('#workspace-tools'),$('#data-status'),measure,$('.action-bar'));
    // Common tools belong to the data screen. Image management has its own page.
    const imageButton=Array.from($('#workspace-tools').querySelectorAll('button')).find(b=>b.textContent==='实验图片');imageButton?.remove();
    const settings=$('#page-settings');settings.append(h('h3','page-heading','计算约定与报告信息'),h('p','page-description','按实验讲义核对仪器参数、置信概率和不确定度设置。报告信息可留空。'),$('.settings-strip'),$('#meta-card'),$('.exp-top .principle'));
    const report=$('#page-report');const empty=h('div','report-empty');empty.id='report-empty';empty.append(h('h3',null,'从原始读数生成报告'),h('p',null,'公式、代入过程、计算表和结果将按章节组织。'),LabUX.button('生成报告',()=>runCompute(true),true));report.append(empty,$('#report'));
    const charts=$('#page-charts');const toolbar=h('div','gallery-toolbar');toolbar.append(h('h3','page-heading','报告插图'));const zip=LabUX.button('全部导出 ZIP',()=>exportAllCharts());zip.id='zip-charts';toolbar.append(zip);const grid=h('div','figure-grid');grid.id='figure-grid';const no=h('div','report-empty');no.id='figure-empty';no.append(h('h3'),h('p'),LabUX.button('前往计算报告',()=>go('report')));charts.append(toolbar,grid,no);
    dock=Lens.createComponent('dock',{label:'实验工作区',options:Object.entries(names).map(([value,label])=>({value,label})),value:'data',onChange:value=>go(value)});stage.append(dock.element);
    glass=Lens.createGlassSystem(stage,{material:'thick',scene:'aurora',motion:false,audio:{muted:true},artwork:(ctx,{width,height})=>{
      const gradient=ctx.createLinearGradient(0,height,width,0);gradient.addColorStop(0,'#e8e6e1');gradient.addColorStop(.48,'#d6d8d3');gradient.addColorStop(1,'#e3dfd9');ctx.fillStyle=gradient;ctx.fillRect(0,0,width,height);
      ctx.strokeStyle='rgba(255,255,255,.46)';ctx.lineWidth=height*.2;ctx.beginPath();ctx.moveTo(-width*.1,height*.85);ctx.bezierCurveTo(width*.2,height*.4,width*.65,height*.8,width*1.1,-height*.15);ctx.stroke();
    }});
    const home=$('#view-home');const heading=h('div','home-toolbar');heading.id='home-selection';const title=h('h2',null,'已校准实验');const all=h('a',null,'查看全部实验 →');all.href='#/catalog';heading.append(title,all);home.querySelector('.toolbar').before(heading);
    const detail=h('details','home-disclosure');detail.append(h('summary',null,'校准范围与使用说明'));home.querySelectorAll('.home-note').forEach(note=>{const p=h('p',null,note.textContent.trim());detail.append(p);note.remove();});home.append(detail);
    ready=true;groupTabs();route();
    window.addEventListener('resize',()=>figures.forEach(c=>c.resize()));
    window.addEventListener('pagehide',event=>{if(!event.persisted){disposeFigures();glass?.destroy();dock?.destroy();}});
    window.addEventListener('beforeprint',LabUX.preparePrintCharts);
    window.addEventListener('afterprint',()=>document.querySelectorAll('#report .print-chart').forEach(svg=>svg.remove()));
  }
  function homeLayout(catalog){
    document.body.classList.toggle('more-experiments',catalog);
    $('#view-home .toolbar').hidden=!catalog;
    const heading=$('#home-selection');if(heading){heading.querySelector('h2').textContent=catalog?'全部实验与工具':'已校准实验';const link=heading.querySelector('a');link.href=catalog?'#/':'#/catalog';link.textContent=catalog?'← 返回工作台':'查看全部实验 →';}
    const hero=$('#view-home .hero');hero.hidden=catalog;
    $('#view-home').querySelectorAll('.exp-card').forEach(card=>card.hidden=!catalog&&CALIB[card.dataset.id]!=='ok');
  }
  return {setup,show,go,groupTabs,homeLayout,get ready(){return ready;},get active(){return active;}};
})();
const renderFormWithImport=renderForm;
renderForm=function(exp,values){renderFormWithImport(exp,values);if(exp===Kelvin.exp)Kelvin.bindForm();Workspace.groupTabs();};
const readFormValues=readInputs;
readInputs=function(exp){
  const v=readFormValues(exp);
  if(!v)return null;
  for(const field of exp.fields.filter(f=>f.checkRows)){
    try{field.checkRows(v[field.key]);}catch(error){
      document.querySelectorAll('[data-tkey="'+field.key+'"][data-c="0"]').forEach(input=>input.classList.add('err'));
      toast(error.message);return null;
    }
  }
  return v;
};
const computeOriginal=runCompute;
runCompute=function(pushHistory){
  if(Workspace.ready)Workspace.show('report',true);
  computeOriginal(pushHistory);
  if(Workspace.ready){if(lastModel){Workspace.show('report',true);}else{Workspace.show('data',true);const first=$('#exp-form .err');if(first){const group=first.closest('fieldset')?.querySelector('legend')?.textContent;Array.from($('#measure-tabs').children).find(b=>b.textContent===group)?.click();first.focus();}}}
};
route=function(){
  const parts=(location.hash||'#/').slice(2).split('/');
  if(parts[0]==='exp'){
    if(!currentExp||currentExp.id!==parts[1]||$('#view-exp').hidden)openExp(parts[1]);else showView('exp');
    if(currentExp)Workspace.show(parts[2]||'data');
  }else if(parts[0]==='guide'){showView('guide');renderGuideMath();}
  else{if(currentExp)LabUX.persist();if(parts[0]!=='catalog'){homeCat='全部';homeQuery='';$('#search-input').value='';}showView('home');renderHome();Workspace.homeLayout(parts[0]==='catalog');}
};
document.addEventListener('DOMContentLoaded',Workspace.setup);
