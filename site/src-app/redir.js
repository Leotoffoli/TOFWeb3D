// Address used before the home page existed: a ready-made part goes to the application, anything else to the home page.
const b=new URLSearchParams(location.search).get('base');location.replace(b?'./app.html?base='+encodeURIComponent(b):'./');
