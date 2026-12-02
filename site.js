const study = document.querySelector('.art-sheet');
if (study) {
  for (const button of study.querySelectorAll('[data-show]')) {
    button.addEventListener('click', () => {
      study.dataset.face = button.dataset.show;
      for (const choice of study.querySelectorAll('[data-show]')) {
        choice.setAttribute('aria-pressed',String(choice === button));
      }
      const illustration = study.dataset.face === 'image';
      study.querySelector('.caption').textContent = illustration ? '灰原哀 / 人物插画' : '灰原哀 / 人物侧影';
      study.querySelector('.art-window').setAttribute('aria-label', illustration ? '打开完整海报，当前为灰原哀与黑猫的插画' : '打开完整海报，当前为灰原哀的短发侧影');
    });
  }
}
