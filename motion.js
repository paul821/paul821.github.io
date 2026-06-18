(function(){
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Scroll reveals */
  var els = Array.prototype.slice.call(document.querySelectorAll('.m-reveal'));
  if(reduce || !('IntersectionObserver' in window)){
    els.forEach(function(e){ e.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function(entries){
      entries.forEach(function(en){
        if(en.isIntersecting){ en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, {threshold:0.12, rootMargin:'0px 0px -7% 0px'});
    els.forEach(function(e){ io.observe(e); });
  }

  /* Signature draws itself in when scrolled into view */
  var sigs = Array.prototype.slice.call(document.querySelectorAll('.signature'));
  if(!reduce && 'IntersectionObserver' in window){
    var sio = new IntersectionObserver(function(entries){
      entries.forEach(function(en){
        if(en.isIntersecting){ en.target.classList.add('draw'); sio.unobserve(en.target); }
      });
    }, {threshold:0.35});
    sigs.forEach(function(s){ sio.observe(s); });
  }

  /* Typing hero — preserves <em> emphasis */
  var typeEl = document.querySelector('[data-typing]');
  if(typeEl){
    typeEl.style.visibility = 'visible';
    if(!reduce){
      var chars = [];
      Array.prototype.slice.call(typeEl.childNodes).forEach(function(n){
        var em = n.nodeType === 1 && n.tagName === 'EM';
        var txt = n.textContent;
        for(var k=0;k<txt.length;k++) chars.push({ch:txt[k], em:em});
      });
      typeEl.textContent = '';
      var caret = document.createElement('span');
      caret.className = 'm-caret';
      typeEl.appendChild(caret);
      var i = 0;
      (function step(){
        if(i >= chars.length){ caret.classList.add('done'); return; }
        var c = chars[i++], prev = caret.previousSibling;
        if(c.em){
          if(prev && prev.nodeName === 'EM'){ prev.textContent += c.ch; }
          else { var em = document.createElement('em'); em.textContent = c.ch; typeEl.insertBefore(em, caret); }
        } else {
          if(prev && prev.nodeType === 3){ prev.textContent += c.ch; }
          else { typeEl.insertBefore(document.createTextNode(c.ch), caret); }
        }
        setTimeout(step, c.ch === ' ' ? 36 : 30);
      })();
    }
  }
})();
