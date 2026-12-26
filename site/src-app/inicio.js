// Home page: what the application is, how to use it, the article and the laboratory.
import {idioma,guardaIdioma,escuro,tema} from './textos.js';
const q=new URLSearchParams(location.search).get('peca');if(q)location.replace('./app.html?base='+encodeURIComponent(q));   // links shared before
const T={
  en:{
    locale:'en-US',title:'TOFWeb3D · Find where your part needs material',lang:'PT',langT:'Mudar para Português',theme:'Light or dark',
    h1:'Find where your part really needs material.',lead:'Show where the part is held and where the force pushes. TOFWeb3D removes the material that helps least and returns a lighter part, ready to download.',
    start:'Start now',example:'See an example',before:'Before',after:'After',slider:'Compare before and after',
    howT:'Three steps',a1:'Choose the part',b1:'Open an STL file of yours or begin with a ready-made example.',a2:'Mark supports and forces',b2:'Tap where it is held and where it is pushed. Drag the marks to adjust them.',a3:'Get the lighter part',b3:'Watch the shape form, compare it with the original and download the STL.',
    advT:'Why use it',c1:'Nothing to install',d1:'It opens in the browser and calculates on the graphics card of your own device.',c2:'Your file stays with you',d2:'The part is not sent to any server.',c3:'You see the effect at once',d3:'Drag a force or a support after the first result, and the part reshapes.',c4:'It takes real parts',d4:'Several forces, regions that must stay and passages that must remain open, all marked on your own geometry.',
    artT:'The article',art1:'The method, the tests and their limits are described in a scientific article.',art2:'There, the results are compared with TOP3D_XL, a published topology optimization code. The complete comparison is in the article.',soon:'The arXiv link will be placed here',
    labT:'Who makes it',lab1:'TOFWeb3D is a project of the Computational Simulation Laboratory (LabSC) of the Instituto Federal do Espírito Santo (Ifes), Campus Aracruz, Brazil, by Leonilson Toffoli Pedrini, Rodolfo G. M. Andrade and Rafael M. Ferro.',lab2:'The work was developed within the PROPEMM graduate program, Ifes Campus Vitória.',labLink:'Visit the laboratory',
    limT:'What it does not do',lim:'It does not calculate stress, fatigue, buckling or safety. Check the part with your own analysis before using it.',
    copy:'© 2026 Pedrini, Andrade & Ferro. All rights reserved.',lic:'Rights and use',logout:'Sign out'
  },
  pt:{
    locale:'pt-BR',title:'TOFWeb3D · Descubra onde a sua peça precisa de material',lang:'EN',langT:'Switch to English',theme:'Claro ou escuro',
    h1:'Descubra onde a sua peça precisa mesmo de material.',lead:'Mostre onde a peça fica presa e onde a força empurra. O TOFWeb3D retira o material que menos ajuda e devolve uma peça mais leve, pronta para baixar.',
    start:'Começar agora',example:'Ver um exemplo',before:'Antes',after:'Depois',slider:'Comparar antes e depois',
    howT:'Três passos',a1:'Escolha a peça',b1:'Abra um arquivo STL seu ou comece por um exemplo pronto.',a2:'Marque apoios e forças',b2:'Toque onde ela fica presa e onde é empurrada. Arraste as marcas para ajustar.',a3:'Receba a peça mais leve',b3:'Veja a forma nascer, compare com a original e baixe o STL.',
    advT:'Por que usar',c1:'Nada para instalar',d1:'Abre no navegador e calcula na placa gráfica do seu próprio aparelho.',c2:'O seu arquivo fica com você',d2:'A peça não é enviada a nenhum servidor.',c3:'Você vê o efeito na hora',d3:'Arraste uma força ou um apoio depois do primeiro resultado, e a peça se refaz.',c4:'Aceita peças reais',d4:'Várias forças, regiões que devem ficar e passagens que devem continuar abertas, tudo marcado na sua própria geometria.',
    artT:'O artigo',art1:'O método, os testes e os seus limites estão descritos em um artigo científico.',art2:'Nele, os resultados são comparados com o TOP3D_XL, um código publicado de otimização topológica. A comparação completa está no artigo.',soon:'O link do arXiv entrará aqui',
    labT:'Quem faz',lab1:'O TOFWeb3D é um projeto do Laboratório de Simulação Computacional (LabSC), do Ifes Campus Aracruz, feito por Leonilson Toffoli Pedrini, Rodolfo G. M. Andrade e Rafael M. Ferro.',lab2:'O trabalho foi desenvolvido no programa de pós-graduação PROPEMM, do Ifes Campus Vitória.',labLink:'Conhecer o laboratório',
    limT:'O que ele não faz',lim:'Ele não calcula tensão, fadiga, flambagem nem segurança. Verifique a peça com a sua própria análise antes de usar.',
    copy:'© 2026 Pedrini, Andrade & Ferro. Todos os direitos reservados.',lic:'Direitos e uso',logout:'Sair'
  }
};
const $=id=>document.getElementById(id);let lang=idioma();
function apply(){
  const t=T[lang];document.documentElement.lang=t.locale;document.title=t.title;
  for(const x of document.querySelectorAll('[data-t]'))x.textContent=t[x.dataset.t];
  $('lang').textContent=t.lang;for(const [id,k] of [['lang','langT'],['theme','theme'],['slider','slider']]){$(id).title=t[k];$(id).setAttribute('aria-label',t[k])}
}
const cut=()=>{const p=+$('slider').value;$('before').style.clipPath=`inset(0 ${100-p}% 0 0)`;$('after').style.clipPath=`inset(0 0 0 ${p}%)`;$('cut').style.left=p+'%'};
$('slider').oninput=cut;$('lang').onclick=()=>{lang=lang==='en'?'pt':'en';guardaIdioma(lang);apply()};$('theme').onclick=()=>tema(!escuro());
apply();cut();
