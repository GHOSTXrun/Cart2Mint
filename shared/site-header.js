import { project } from '../project.js';

const social = document.querySelector('[data-project-social]');
if (project.xUrl) {
  social.href = project.xUrl;
  social.hidden = false;
}

const contract = document.querySelector('[data-project-contract]');
if (project.mint) {
  const readout = contract.querySelector('b');
  const label = project.mint.slice(0, 4) + '…' + project.mint.slice(-4);
  let reset;
  contract.disabled = false;
  contract.title = project.mint;
  contract.setAttribute('aria-label', 'Copy ' + project.ticker + ' contract address');
  readout.textContent = label;
  contract.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(project.mint);
      readout.textContent = 'Copied';
      clearTimeout(reset);
      reset = setTimeout(() => { readout.textContent = label; }, 1600);
    } catch {
      readout.textContent = label;
    }
  });
}
