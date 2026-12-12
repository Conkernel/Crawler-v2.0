export function parseSearch(input, preservePhrases = false) {
  const groups=[[]];
  const pattern=/\s*(-?)(?:"([^"]+)"|([^\s"]+))/gy;
  let pos=0;
  while(pos<input.length){
    pattern.lastIndex=pos;
    const m=pattern.exec(input);
    if(!m)throw new Error('Sintaxis incorrecta: revisa las comillas.');
    pos=pattern.lastIndex;
    if(pos<input.length&&!/\s/.test(input[pos]))throw new Error('Separa los términos con espacios.');
    if(!m[1]&&m[2]===undefined&&m[3]==='OR'){
      groups.push([]);
    }else{
      const term=(m[2]??m[3]).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
      if(!term.trim()||term==='-')throw new Error('Término vacío.');
      groups.at(-1).push({ text: term, exclude: m[1] === '-', ...(preservePhrases && m[2] !== undefined ? { phrase: true } : {}) });
    }
    if(groups.length>4||groups.at(-1).length>8)throw new Error('Máximo de cuatro grupos y ocho términos por grupo.');
  }
  if(groups.some(g=>!g.some(t=>!t.exclude&&/[\p{L}\p{N}]{3}/u.test(t.text))))throw new Error('Cada grupo necesita un término positivo de al menos tres caracteres alfanuméricos consecutivos.');
  return groups;
}
