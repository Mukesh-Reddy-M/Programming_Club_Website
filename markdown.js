// Render only elements created here. Source text never becomes HTML.
function clubMarkdown(source) {
  const fragment=document.createDocumentFragment();
  function inline(parent,line) {
    const pattern=/`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\((https:\/\/[^\s()<>]+)\)/g;
    let offset=0;
    for(const match of line.matchAll(pattern)){
      parent.append(line.slice(offset,match.index));
      const part=document.createElement(match[1]?'code':match[2]?'strong':match[3]?'em':'a');
      part.textContent=match[1]||match[2]||match[3]||match[4];
      if(match[5])part.href=match[5];
      parent.append(part);offset=match.index+match[0].length;
    }
    parent.append(line.slice(offset));
  }
  let code=null,list=null,para=null;
  for(const line of source.split(/\r?\n/)){
    if(line.startsWith('```')){list=para=null;if(code){code=null;continue;}code=document.createElement('pre');fragment.append(code);continue;}
    if(code){code.append(line+'\n');continue;}
    if(!line.trim()){list=para=null;continue;}
    if(/^[-*] /.test(line)){para=null;if(!list){list=document.createElement('ul');fragment.append(list);}const li=document.createElement('li');inline(li,line.slice(2));list.append(li);continue;}
    list=null;
    if(/^#{1,3} /.test(line)){para=null;const heading=document.createElement('h3');inline(heading,line.replace(/^#+ /,''));fragment.append(heading);continue;}
    if(!para){para=document.createElement('p');fragment.append(para);}else para.append(document.createElement('br'));
    inline(para,line);
  }
  return fragment;
}
function attachPreview(input) {
  const preview=document.createElement('div');preview.className='markdown-preview';
  input.parentElement.after(preview);
  const render=()=>preview.replaceChildren(clubMarkdown(input.value));
  input.addEventListener('input',render);render();
}
