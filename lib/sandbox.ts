// Runs untrusted, model-written game code safely in the browser.
// The game is loaded into <iframe sandbox="allow-scripts"> (no same-origin, no navigation, no popups)
// with a Content-Security-Policy that blocks every network request. A small probe is injected so the
// playtest bot can press keys and read the game's state. The game itself has no way to reach the page.

const CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'";

const PROBE = `(function(){
  var frames=0;
  var send=function(m){ try{ m.__probe=true; parent.postMessage(m,'*'); }catch(e){} };
  window.addEventListener('error',function(e){ send({type:'error',message:String(e.message||'error'),line:e.lineno||0}); });
  window.addEventListener('unhandledrejection',function(e){ send({type:'error',message:'Unhandled promise rejection: '+String(e.reason),line:0}); });
  var raf=window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame=function(cb){ return raf(function(t){ frames++; cb(t); }); };
  function sample(){
    var c=document.querySelector('canvas'); if(!c) return null;
    try{
      var x=c.getContext('2d'), w=c.width, h=c.height; if(!x||!w||!h) return null;
      var seen={}, n=0, hash=0;
      for(var i=0;i<16;i++) for(var j=0;j<16;j++){
        var d=x.getImageData(Math.floor((i+.5)*w/16),Math.floor((j+.5)*h/16),1,1).data;
        var v=(d[0]<<16)|(d[1]<<8)|d[2]; if(!seen[v]){seen[v]=1;n++;} hash=(hash*31+v)|0;
      }
      return {colors:n,hash:hash,w:w,h:h};
    }catch(e){ return null; }
  }
  function state(){
    try{
      if(!window.__game||typeof window.__game.getState!=='function') return null;
      return JSON.parse(JSON.stringify(window.__game.getState()));
    }catch(e){ return {__error:String(e)}; }
  }
  window.addEventListener('message',function(e){
    var m=e.data; if(!m||!m.__bot) return;
    if(m.type==='key'){
      var ev=new KeyboardEvent(m.down?'keydown':'keyup',{key:m.key,code:m.code,keyCode:m.keyCode,which:m.keyCode,bubbles:true,cancelable:true});
      (document.body||document).dispatchEvent(ev);
    } else if(m.type==='call'){
      try{ window.__game[m.fn](); }catch(err){ send({type:'error',message:'__game.'+m.fn+'() threw: '+String(err),line:0}); }
    } else if(m.type==='poll'){
      send({type:'tick',id:m.id,frames:frames,canvas:sample(),state:state()});
    } else if(m.type==='focus'){
      try{ window.focus(); }catch(err){}
    }
  });
  window.addEventListener('load',function(){ send({type:'ready'}); });
})();`;

export function buildSrcdoc(code: string): string {
  const inject = `<meta http-equiv="Content-Security-Policy" content="${CSP}"><script>${PROBE}</script>`;
  if (/<head[^>]*>/i.test(code)) return code.replace(/<head[^>]*>/i, (m) => m + inject);
  if (/<html[^>]*>/i.test(code)) return code.replace(/<html[^>]*>/i, (m) => `${m}<head>${inject}</head>`);
  return `<!doctype html><html><head>${inject}</head><body>${code}</body></html>`;
}
