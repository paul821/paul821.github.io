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
})();
