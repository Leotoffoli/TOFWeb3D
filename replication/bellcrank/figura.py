# Usage: python3 figura.py <captures dir> <out.png>. Crops five regions of live captures; no pixel is edited.
import sys
from PIL import Image, ImageDraw, ImageFont
d, out = sys.argv[1:3]; op = lambda n: Image.open(f'{d}/{n}.png').convert('RGB')
mt, mp, rt, rn = op('marcas_tela'), op('marcas_painel'), op('resultado_two_tela'), op('resultado_two_numeros')
a, b = mt.crop((250, 376, 1650, 1640)), rt.crop((250, 376, 1650, 1640)); c, e, h = mp.crop((1864, 184, 3000, 2404)), rn.crop((1864, 184, 3000, 1452)), rn.crop((1864, 2700, 3000, 3484))
W, g, lab = 3600, 54, 74; k = (W-2*g); ra, rc = a.height/a.width, c.height/c.width
left = round((rc*k/2-(lab+20))/(2*ra+rc/2)); right = (k-left)//2; fit = lambda im, w: im.resize((w, round(im.height*w/im.width)), Image.LANCZOS)
a, b, c, e, h = fit(a, left), fit(b, left), fit(c, right), fit(e, right), fit(h, right); H = max(2*lab+20+a.height+b.height, lab+c.height, 2*lab+20+e.height+h.height)+4
S = Image.new('RGB', (W, H), 'white'); D = ImageDraw.Draw(S); F = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', 58)
def put(im, x, y, t): D.text((x, y), t, font=F, fill='black'); S.paste(im, (x, y+lab)); D.rectangle((x, y+lab, x+im.width-1, y+lab+im.height-1), outline=(150, 165, 178), width=3)
put(a, 0, 0, '(a)'); put(b, 0, lab+a.height+20, '(b)'); put(c, left+g, 0, '(c)'); put(e, left+2*g+right, 0, '(d)'); put(h, left+2*g+right, lab+e.height+20, '(e)')
S.save(out, optimize=True); print(S.size, 'altura a 181 mm: %.0f mm' % (181*H/W), 'texto de 16 px: %.2f mm' % (16*3*right/1136*181/W))
