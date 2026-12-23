// Cloud field shared by the sky renderer and the ground cloud shadows, plus the cloud ray march.

export const COVER_GLSL = /* glsl */`
uniform sampler2D tNoise;
uniform vec4 uCloudP;   // x coverage, y stratiform, z base height (world y), w thickness
uniform vec2 uWindOff;  // accumulated wind drift, metres
float cloudCover(vec2 p){
  vec2 q=p+uWindOff;
  // elongated synoptic cloud streets + mesoscale clusters + broken wisps so clear-day clouds form natural connected decks instead of cotton-ball beads
  vec2 warp=vec2(textureLod(tNoise,q/26000.+.13,0.).b-.5,textureLod(tNoise,q.yx/24000.+.67,0.).a-.5)*4600.;
  vec2 qw=q+warp;
  vec2 band=vec2(qw.x*.78+qw.y*.62,-qw.x*.62+qw.y*.78)*vec2(.65,1.35);
  float a=textureLod(tNoise,band/19500.,3.).r; // smooth masses only: the billows come from the volume noise
  float b=textureLod(tNoise,qw/7600.+.37,3.7).g;
  float d=textureLod(tNoise,q.yx/2900.+.71,4.).b;
  float n=a*.58+b*.33+d*.09,big=a*.64+b*.36;
  float th=mix(.715,.20,uCloudP.x);
  float c=smoothstep(th-.09,th+.26,n);
  // keep faint connecting bridges between neighbouring cumulus cells
  float bridge=smoothstep(th-.10,th+.12,big)*(.6+.4*smoothstep(.35,.72,d))*.30;
  c=max(c,bridge*(1.-uCloudP.y)*smoothstep(.04,.22,uCloudP.x));
  // a cloud needs a body: whatever has no large mass behind it evaporates, so no crumbs drift between the real ones
  c*=smoothstep(th+.055,th+.17,big);c=max(0.,c-.07)/.93;
  return mix(c,.62+.38*smoothstep(.25,.75,n),uCloudP.y);
}
`;

export const CLOUD_GLSL = COVER_GLSL + /* glsl */`
uniform sampler3D tDetail;
uniform vec3 uKeyDir,uSunCloud,uSunCirrus,uCloudAmb,uCloudBot;
uniform float uCirrus,uDens,uTime;
uniform vec4 uBolt;     // xyz world position of the current lightning, w intensity
float hg(float mu,float g){return (1.-g*g)/(12.566*pow(1.+g*g-2.*g*mu,1.5));}
float cloudDensity(vec3 p,float h,bool cheap){
  if(h<0.||h>1.)return 0.;
  // subtle altitude wind shear so cumulus towers lean naturally
  vec2 sh=vec2(140.,55.)*h*(1.-.6*uCloudP.y);
  // billows push the walls in and out differently at every height, so no cloud is a column of its own map
  vec3 wv=(p+vec3(uWindOff.x,0.,uWindOff.y)*1.1)/vec3(2300.,1500.,2300.);
  vec4 w1=textureLod(tDetail,wv,0.),w2=textureLod(tDetail,wv.zxy*2.3+.37,0.);
  float wa=mix(420.,120.,uCloudP.y)*smoothstep(-.05,.5,h);
  float c=cloudCover(p.xz+sh+vec2(w1.r-.5,w2.r-.5)*wa*1.7+vec2(w1.g-.5,w2.g-.5)*wa);
  if(c<=0.)return 0.;
  c=1.-(1.-c)*(1.-c); // round shoulders instead of a point over the thickest spot
  // a flat base and a rounded body: the higher a layer, the more of the core it needs, so sides lean in and tops are domes
  float lay=uCloudP.y,need=mix(.05+.93*pow(h,1.75),.20*h,lay);
  float d=clamp((c-need)*mix(3.1,2.2,lay),0.,1.)*smoothstep(0.,.07,h)*(1.-smoothstep(.86,1.,h));
  if(d<=0.)return 0.;
  if(!cheap){
    float far=1.-smoothstep(14000.,34000.,distance(p.xz,cameraPosition.xz)); // the small billows are finer than a sky texel out there
    vec3 pw=p+vec3(uWindOff.x,0.,uWindOff.y)*1.35+vec3(sh.x,0.,sh.y);
    pw+=(textureLod(tDetail,pw/2700.,0.).r-.5)*vec3(120.,70.,-120.); // breaks up straight columns
    float e1=textureLod(tDetail,pw/1500.,0.).r;
    float e2=textureLod(tDetail,(pw+vec3(0.,uTime*3.2,0.))/470.,0.).r;
    float e3=textureLod(tDetail,(pw+vec3(0.,uTime*5.4,0.))/150.,0.).r;
    e2=mix(.5,e2,mix(.45,1.,far));e3=mix(.5,e3,far);float e4=textureLod(tDetail,(pw+vec3(uTime*2.,uTime*7.,0.))/57.,0.).r,nr=1.-smoothstep(2500.,9000.,distance(p.xz,cameraPosition.xz));float detail=e1*.46+e2*.33+e3*.21+(e4-.5)*.13*nr;
    // crisp flattened base with heavier ragged wispy erosion on sides and billowing tops
    float edgeW=1.-smoothstep(.15,.65,c);
    float er=mix(mix(.46,.80,smoothstep(.05,.40,h))+edgeW*.10,.38,uCloudP.y);
    d=clamp((d-(1.-detail)*er-.035)/(1.-.60*er),0.,1.);d*=smoothstep(.05,.27,c); // nothing left over at the rim
    // shred wispy fringes along the flat base perimeter without rounding the whole bottom into a ball
    float baseShred=smoothstep(.0,.12,h);
    d*=mix(.55+.45*smoothstep(.25,.75,e2*.6+e3*.4),1.,baseShred);
  }
  return d;
}
float shellT(float dy,float h){ // distance to height h above the camera over a gently curved earth
  const float R=250000.;float b=R*dy;return -b+sqrt(b*b+2.*R*h+h*h);
}
// composites cirrus then cumulus over col; returns transmittance
float clouds(vec3 ro,vec3 rd,inout vec3 col,float jitter,int nSteps){
  float trans=1.;
  if(rd.y<=.004)return 1.;
  vec3 sky=col;
  float horizon=smoothstep(.004,.07,rd.y);
  float mu=dot(rd,uKeyDir);
  if(uCirrus>.01){
    float t=shellT(rd.y,max(uCloudP.z+2600.-ro.y,200.));
    vec2 q=ro.xz+rd.xz*t+uWindOff*2.4;
    float s=texture(tNoise,q*vec2(1./34000.,1./8200.)).a,m=texture(tNoise,q.yx/26000.+.61).r;
    float fine=texture(tNoise,q*vec2(1./9000.,1./2600.)).b;
    float a=smoothstep(.42,.95,s*.62+m*.3+fine*.2-.05)*uCirrus*horizon;
    if(a>.002){
      vec3 c=uSunCirrus*(hg(mu,.72)*.55+.055)+uCloudAmb*.75;
      c=mix(c,sky,1.-exp(-t/90000.));
      col=mix(col,c,a*.72);trans*=1.-a*.5;
    }
  }
  if(uCloudP.x>.015){
    float h0=max(uCloudP.z-ro.y,30.),h1=max(uCloudP.z+uCloudP.w-ro.y,h0+50.);
    float t0=shellT(rd.y,h0),t1=shellT(rd.y,h1);
    // long strides through clear air, short ones inside a cloud: soft edges without contour lines
    float len=min(t1-t0,uCloudP.w*7.),big=len/float(nSteps)*2.1,fine=min(big,uCloudP.w*mix(.022,.05,uCloudP.y)*(1.+t0/16000.)),ds=big,t=t0+big*jitter,tEnd=t0+len;int dry=0;
    vec3 L=vec3(0);float T=1.;
    float phase=mix(hg(mu,-.18),hg(mu,.62),.62)+hg(mu,.9)*.12;
    for(int i=0;i<nSteps*2;i++){
      if(t>tEnd)break;
      vec3 p=ro+rd*t;
      float h=(p.y+t*t/500000.-uCloudP.z)/uCloudP.w;
      float d=cloudDensity(p,h,false);
      if(d>.004&&ds>fine){t-=ds-fine*(.25+jitter);ds=fine;dry=0;continue;} // step back to the edge
      if(d>.004){dry=0;
        float od=0.,s=26.,lt=0.;
        for(int j=0;j<5;j++){lt+=s;vec3 q=p+uKeyDir*(lt-s*.5);od+=cloudDensity(q,h+uKeyDir.y*(lt-s*.5)/uCloudP.w,j>1)*s;s*=2.15;}
        od*=uDens;
        float beer=exp(-od)+.32*exp(-od*.18);
        float powder=1.-.6*exp(-d*7.);
        vec3 S=uSunCloud*phase*beer*powder*3.4+mix(uCloudBot,uCloudAmb,clamp(h*1.15,0.,1.));
        if(uBolt.w>0.){vec3 dd=p-uBolt.xyz;S+=vec3(.55,.65,1.)*uBolt.w*exp(-dot(dd,dd)/1.6e6)*9.;}
        float e=exp(-d*uDens*ds);
        L+=T*S*(1.-e);T*=e;
        if(T<.015){T=0.;break;}
      }else if(ds<big&&++dry>5)ds=big;
      t+=ds;
    }
    float a=(1.-T)*horizon;
    if(a>.001){
      vec3 c=L/max(1.-T,1e-3);
      c=mix(c,sky,(1.-exp(-t0/38000.))*(1.-uCloudP.y*.7));
      col=mix(col,c,a);trans*=1.-a;
    }
  }
  // far overcast toward the horizon
  float ov=uCloudP.y*(1.-horizon);
  if(ov>0.){col=mix(col,uCloudAmb*.9,ov);trans*=1.-ov;}
  return trans;
}
`;
