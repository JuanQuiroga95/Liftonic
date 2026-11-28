'use client';
export function openPrintOverlay(html: string) {
  const iframe=document.createElement('iframe');
  iframe.title='Informe de evolución';
  iframe.style.cssText='position:fixed;left:-10000px;top:0;width:800px;height:100vh;';
  iframe.setAttribute('sandbox','allow-same-origin allow-modals');
  iframe.onload=()=>{iframe.contentWindow?.focus();iframe.contentWindow?.print();};
  iframe.srcdoc=html;
  document.body.appendChild(iframe);
  setTimeout(()=>iframe.remove(),120000);
}
