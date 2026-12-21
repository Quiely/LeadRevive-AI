'use strict';
const $=id=>document.getElementById(id);
function reset(){ $('status').textContent='New enquiry'; $('reply').textContent=''; $('approve').disabled=true; }
$('lead').addEventListener('change',reset); $('reset').addEventListener('click',reset);
$('draft').addEventListener('click',()=>{ $('reply').textContent='Hello, thank you for your enquiry about '+$('lead').value.toLowerCase()+'. Would you like to arrange a consultation?'; $('status').textContent='Draft awaiting review'; $('approve').disabled=false; });
$('approve').addEventListener('click',()=>{ $('status').textContent='Approved locally — nothing sent'; $('approve').disabled=true; });
$('calc').addEventListener('submit',e=>{e.preventDefault();if(!e.currentTarget.reportValidity())return;const [n,m,r,c,v]=['n','m','r','c','v'].map(id=>$(id).valueAsNumber);const recovered=n*m*r/10000; $('result').textContent=recovered.toFixed(1)+' expected recovered enquiries · '+new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(recovered*c*v/100)+' hypothetical project revenue';});