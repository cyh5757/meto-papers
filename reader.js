'use strict';
const base='https://meto-papers.pages.dev/';
const key=location.hash.slice(1);
if(/^(review|scratch|labs)-[a-z0-9][a-z0-9-]{0,70}$/.test(key))location.replace(base+'read/'+key+'/');
else location.replace(base+(/^(about-(review|scratch|labs)|top|list)$/.test(key)?'#'+key:''));
