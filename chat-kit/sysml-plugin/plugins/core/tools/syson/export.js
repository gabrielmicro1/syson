window.clickL = (l) => { const b=[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.title)===l); if(b){b.click(); return true} return false; };
window.sleep = ms => new Promise(r=>setTimeout(r,ms));
window.layout = async (name) => { clickL('arrangeAllButton.openMenu'); await sleep(500); let it=[...document.querySelectorAll('[role=menuitem]')].find(e=>e.textContent.trim()===name); if(!it){ clickL('arrangeAllButton.openMenu'); await sleep(500); it=[...document.querySelectorAll('[role=menuitem]')].find(e=>e.textContent.trim()===name);} if(!it) return 'no item'; it.click(); await sleep(4000); clickL('Fit to screen'); await sleep(800); return 'ok'; };
window.exportPng = async (file, lay) => {
  for (let i=0;i<30 && !document.querySelector('.react-flow__node');i++) await sleep(500);
  await sleep(1500);
  const nodes = document.querySelectorAll('.react-flow__node').length;
  const l = await layout(lay || 'Flow Layout');
  window.captured=[]; const oc=HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click=function(){ if(this.download){ window.captured.push({name:this.download, href:this.href}); return; } return oc.call(this); };
  clickL('export to image'); await sleep(700);
  const it=[...document.querySelectorAll('[role=menuitem],[role=menu] li, button')].find(e=>e.textContent.trim()==='PNG'); it.click();
  for(let i=0;i<40 && !window.captured.length;i++) await sleep(500);
  if(!window.captured.length) return file+': no export';
  const blob=await fetch(window.captured[0].href).then(r=>r.blob());
  const r=await fetch('http://127.0.0.1:8766/'+file,{method:'POST',body:blob}).then(r=>r.text());
  return file+': '+r+' nodes='+nodes+' layout='+l+' bytes='+blob.size;
};
'export helpers loaded';
