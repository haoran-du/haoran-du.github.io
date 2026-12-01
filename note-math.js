if (window.renderMathInElement) {
 window.renderMathInElement(document.querySelector('.reading-note'), {
  delimiters: [{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false},{left:'\\(',right:'\\)',display:false},{left:'\\[',right:'\\]',display:true}],
  throwOnError:false, trust:false
 });
}
