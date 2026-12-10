// Loader unico do pre-banco JSON (portal antigo).
// Manifest pequeno sem cache -> arquivo com ?v=sha256 (cache do navegador/CDN).
// OpenSheet nao e consultado aqui; fallback e decisao da pagina.
(function(){
  let manifestPromise=null;
  function baseDados(){return new URL('../dados/',document.currentScript?document.currentScript.src:location.href).href;}
  async function manifest(){
    if(!manifestPromise) manifestPromise=fetch(baseDados()+'_manifest_portal.json',{cache:'no-store'})
      .then(r=>{if(!r.ok)throw new Error('manifest HTTP '+r.status);return r.json();});
    return manifestPromise;
  }
  async function load(nome){
    const m=await manifest().catch(()=>null);
    const v=m&&m.datasets&&m.datasets[nome]?m.datasets[nome].sha256.slice(0,16):'sem-manifest';
    const r=await fetch(baseDados()+nome+'?v='+v);
    if(!r.ok) throw new Error(nome+' HTTP '+r.status);
    return r.json();
  }
  async function loadMany(nomes){return Promise.all(nomes.map(n=>load(n).catch(()=>[])));}
  window.RadarData={manifest,load,loadMany,baseDados};
})();
