// Área (shoelace) em unidades do desenho², sempre positiva.
export function area(p){let a=0;const [x0,y0]=p[0];for(let i=1;i<p.length;i++)a+=(p[i-1][0]-x0)*(p[i][1]-y0)-(p[i][0]-x0)*(p[i-1][1]-y0);return Math.abs(a)/2}

export function centroide(p){let a=0,x=0,y=0;const [x0,y0]=p[0];for(let i=1;i<p.length;i++){const ax=p[i-1][0]-x0,ay=p[i-1][1]-y0,bx=p[i][0]-x0,by=p[i][1]-y0,f=ax*by-bx*ay;a+=f;x+=(ax+bx)*f;y+=(ay+by)*f}return a?[x0+x/(3*a),y0+y/(3*a)]:p[0]}

export function pontoDentro([x,y],p){let d=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const [a,b]=p[i],[c,e]=p[j];if((b>y)!==(e>y)&&x<(c-a)*(y-b)/(e-b)+a)d=!d}return d}
