(() => {
  const search=document.getElementById('search'), city=document.getElementById('city'), empty=document.getElementById('empty');
  const cards=[...document.querySelectorAll('#results [data-search]')];
  const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  function filter(){
    const q=norm(search.value), zone=city.value;
    let visible=0;
    for(const card of cards){
      card.hidden=!(norm(card.dataset.search).includes(q)&&(!zone||zone===card.dataset.city));
      if(!card.hidden) visible++;
    }
    empty.hidden=visible!==0;
  }
  search.addEventListener('input',filter);
  city.addEventListener('change',filter);
  filter();
})();
