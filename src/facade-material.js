import { LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, Texture } from 'three';

export const facadeAtlas = Object.freeze({file: 'facade-atlas.webp', bytes: 43904,
  sha256: 'd36e5087778d860634e750cc54ea289000eaec125cb0aa8a656eeb28a75a9711'});
const facadeUniforms = () => ({
  fieldFacadeAtlas: {value: null}, fieldFacadeReady: {value: 0}, fieldFacadeLite: {value: 0},
  fieldSky: {value: null},
});
export const neutralFacadeUniforms = facadeUniforms();

export function createFacadeAtlas() {
  const uniforms = facadeUniforms();
  let request;
  function load() {
    return request ??= (async () => {
      try {
        const response = await fetch(`/station/${facadeAtlas.file}?v=${facadeAtlas.sha256}`,
          {credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(20000)});
        if (!response.ok) throw Error('Facade atlas unavailable');
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength !== facadeAtlas.bytes) throw Error('Facade atlas size mismatch');
        const sha = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        if ([...sha].map(byte => byte.toString(16).padStart(2, '0')).join('') !== facadeAtlas.sha256)
          throw Error('Facade atlas hash mismatch');
        const image = await createImageBitmap(new Blob([bytes], {type: 'image/webp'}),
          {imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
        if (image.width !== 1024 || image.height !== 512) { image.close(); throw Error('Invalid facade atlas dimensions'); }
        const texture = new Texture(image);
        texture.flipY = false; texture.colorSpace = SRGBColorSpace;
        texture.minFilter = LinearMipmapLinearFilter; texture.magFilter = LinearFilter; texture.anisotropy = 4;
        texture.needsUpdate = true;
        uniforms.fieldFacadeAtlas.value = texture;
        uniforms.fieldFacadeReady.value = 1;
        return true;
      } catch { request = null; return false; }
    })();
  }
  return { uniforms, load, setLightweight(value) { uniforms.fieldFacadeLite.value = value ? 1 : 0; } };
}

export const facadeDeclarations = `
  uniform sampler2D fieldFacadeAtlas;
  uniform sampler2D fieldSky;
  uniform float fieldFacadeReady;
  uniform float fieldFacadeLite;
  float facadeJoint(float point, float spacing, float pixel, float width) {
    float at = abs(fract(point / spacing + .5) - .5) * spacing;
    return (1.0-smoothstep(width,width+max(pixel,.002),at))*(1.0-smoothstep(.10,.30,pixel/spacing));
  }
`;

// Atlas slots left to right: living-room slider, casement, entry, storefront;
// balcony, office ribbon, roller shutter, clerestory. Marker sizes are metres.
export function facadeFragment(grounded) {
  return `
    float metres=distance(cameraPosition,vFieldPosition);
    vec3 facing=normalize(vFieldNormal);
    vec2 local=vec2(vFieldFacade.x,vFieldPosition.y-vFieldSpan.x);
    vec2 dx=dFdx(local),dy=dFdy(local),footprint=abs(dx)+abs(dy);
    float family=floor(vFieldFacade.z*.5+.01);
    bool front=mod(vFieldFacade.z,2.0)>.5;
    float wallHeight=max(vFieldSpan.y-vFieldSpan.x,.15);
    float headroom=vFieldSpan.y-vFieldPosition.y;
    float seed=fract(dot(vFieldColor,vec3(11.67,32.14,18.63)));
    float close=1.0-smoothstep(28.0,82.0,metres);
    float daylight=1.0-fieldEvening;
    vec3 paint=pow(vFieldColor,vec3(2.2));
    float roof=step(.48,abs(facing.y));
    float upness=clamp(local.y/wallHeight,0.0,1.0);
    paint*=mix(vec3(.78,.81,.83),vec3(1.05,1.03,1.02),upness);
    facadeRoughness=.87;
    if(roof>.5) {
      float pitched=smoothstep(.025,.28,1.0-abs(facing.y));
      vec3 sheet=mix(vec3(.21,.26,.29),vec3(.34,.31,.28),seed);
      vec3 ceramic=mix(vec3(.124,.170,.196),vec3(.36,.19,.127),smoothstep(.48,.88,seed));
      float seams=facadeJoint(vFieldPosition.x+vFieldPosition.z*.12,1.42,max(footprint.x,footprint.y),.012);
      paint=mix(sheet,ceramic,pitched*.90)*(1.0-seams*close*.13);
    } else {
      vec3 stone=mix(vec3(.32,.33,.30),paint*.78,.52);
      float plinth=(1.0-smoothstep(.32,.48,local.y));
      float trim=(1.0-smoothstep(.10,.25,headroom))*smoothstep(-.10,.025,headroom);
      paint=mix(paint,stone,plinth*.74);
      paint=mix(paint,paint*.7+vec3(.055,.062,.065),trim*.78);
      // Contact shade at the plinth and just beneath the roof overhang.
      paint*=mix(.59,1.,smoothstep(.0,1.1,local.y));
      paint*=mix(.58,1.,smoothstep(.08,.54,headroom));
      if (family>0.0 && close>0.0 && fieldFacadeLite<.5) {
        float joint=family>4.5 ? facadeJoint(local.x,.33,footprint.x,.014) :
          family>3.5 ? max(facadeJoint(local.x,1.5,footprint.x,.016),facadeJoint(local.y,1.2,footprint.y,.014)) :
          facadeJoint(local.y,family>2.5?.53:.24,footprint.y,.014);
        paint*=1.0-joint*close*(family>4.5?.27:.16);
      }
      float fade=1.0-smoothstep(mix(195.0,76.0,fieldFacadeLite),mix(330.0,135.0,fieldFacadeLite),metres);
      if(family>0.0 && fade>0.0 && fieldFacadeReady>.5) {
        float rise=family>4.5?3.0:family>3.5?3.65:family>2.5?3.05:family>1.5?3.26:2.76;
        float bay=family>4.5?3.55:family>3.5?2.72:family>2.5?2.7:family>1.5?3.0:2.55;
        if(!front&&family<=2.0) bay+=.28;
        float run=vFieldFacade.y-.76;
        float columns=max(1.0,floor(run/bay+.14));
        float stepX=run/columns;
        float column=clamp(floor((local.x-.38)/stepX),0.0,columns-1.0);
        float middle=.38+(column+.5)*stepX;
        float level=family>4.5?0.0:max(0.0,floor(local.y/rise));
        float opening=1.0, width=.83, height=1.09, sill=1.08;
        float choice=fract(seed*19.3+column*.618+level*.47);
        bool entry=front&&level<.5&&column==floor(columns*(seed>.50?.34:.67));
        if(family<1.5) {
          if(level>.5) {
            // Compact upstairs windows fit below the eaves of low two-storey houses.
            // Front and side windows share the same sill and head heights.
            width=front?1.38:.83;height=1.06;sill=.69;
          } else if(front) {
            opening=0.0;width=1.79;height=1.90;sill=.49;
          }
        } else if(family<2.5) {
          if(level>.5) {
            width=front?1.48:.83;height=1.21;sill=.94;
          } else if(front) {
            // Give the sign and door to one bay. The others are display windows.
            opening=entry?3.0:5.0;
            width=entry?2.26:2.17;height=entry?2.36:1.57;sill=entry?.35:.68;
          }
        } else if(family>2.5&&family<3.5&&front) {
          opening=level<.5?0.0:4.0;width=1.96;height=level<.5?1.36:1.87;sill=level<.5?.90:.68;
        } else if(family>3.5&&family<4.5) {
          opening=!front&&choice<.23?7.0:5.0;width=front?2.35:1.69;height=1.58;sill=1.07;
        } else if(family>4.5) {
          opening=entry?6.0:7.0;width=entry?2.64:1.22;height=entry?2.51:.65;sill=entry?.18:1.78;
        }
        if(entry&&family<3.5&&family!=2.0) { opening=2.0;width=1.20;height=2.24;sill=.14; }
        if(entry&&family>3.5&&family<4.5) { opening=3.0;width=2.3;height=2.68;sill=.19; }
        // A narrow wall or an uneven edge may not accommodate the complete module.
        // Never squeeze the glazing or let a partial opening cross the eaves.
        float bottom=level*rise+sill,top=bottom+height;
        // Single-storey utility buildings can use their available headroom.
        float liftRoom=family>4.5?min(.55,wallHeight-.40-top):min(rise-.11,wallHeight-.40)-top;
        float liftLimit=level<.5 ? max(0.0,liftRoom) : 0.0;
        float columnU=(local.x-middle)/width+.5;
        float recess=close*(1.-fieldFacadeLite);
        bool inLayout=width<=stepX-.13 && top+.40<=wallHeight && columnU>=0.0 && columnU<=1.0 &&
          local.y>=bottom-.18*recess && local.y<=top+liftLimit;
        if (!front&&family<1.5&&columns>2.0&&choice<.34) inLayout=false;
        if(inLayout) {
          ${grounded?`vec2 tangent=vec2(cos(vFieldFacade.w),sin(vFieldFacade.w));
          vec2 anchor=vFieldPosition.xz+tangent*(middle-local.x)+vec2(tangent.y,-tangent.x)*.14;
          float floorY=vFieldSpan.x;
          float ground=max(cityHeight(anchor,floorY),max(cityHeight(anchor+tangent*width*.49,floorY),cityHeight(anchor-tangent*width*.49,floorY)));
          float lift=max(0.0,ground+.12-(floorY+bottom));
          inLayout=lift<=liftLimit;
          bottom+=lift;`:''}
          // Account for the clear margin in each atlas cell. The contact
          // shade follows its sill even when the opening moves up a slope.
          if(inLayout && local.y<bottom+.10*height && recess>0.) {
            float under=bottom+.064*height-local.y;
            float span=smoothstep(.018,.087,min(columnU,1.-columnU));
            paint*=1.-.49*recess*span*(1.-smoothstep(.008,.19,under));
          }
          if(inLayout && local.y>=bottom && local.y<=bottom+height) {
            vec2 tile=vec2(mod(opening,4.0),1.0-floor(opening*.25));
            float mirror=choice>.47 ? -1.0 : 1.0;
            vec2 windowPos=vec2(.5+mirror*(columnU-.5),(local.y-bottom)/height);
            vec2 gradient=vec2(.25*mirror/width,.5/height),atlasScale=vec2(.25,.5);
            vec4 panel=textureGrad(fieldFacadeAtlas,(tile+windowPos)*atlasScale,dx*gradient,dy*gradient);
            panel.rgb*=mix(vec3(.88,.94,1.0),vec3(1.03,1.0,.95),choice);
            float glass=smoothstep(.009,.075,panel.b-panel.r);
            vec3 ray=normalize(vFieldPosition-cameraPosition);
            float grazing=1.0-smoothstep(.09,.91,abs(dot(facing,ray)));
            float occupied=step(.54,fract(choice*7.41));
            // An inexpensive sky gradient for headsets and distant windows.
            // Only nearby panes sample the current panorama; no reflection pass.
            vec3 reflectedRay=reflect(ray,facing);
            float above=smoothstep(-.16,.24,reflectedRay.y);
            vec3 reflected=mix(vec3(.064,.092,.099),vec3(.31,.54,.77),above);
            if(recess>0.0 && glass>.0) {
              vec3 sky=textureLod(fieldSky,equirectUv(reflectedRay),0.).rgb;
              reflected=mix(reflected,sky,above*close*.78);
              // Vary blind heights and folds per opening, leaving frames intact.
              float blind=smoothstep(.56,.59,choice)*smoothstep(.96-choice*.51,1.-choice*.51,windowPos.y);
              float folds=.82+.18*cos(windowPos.x*53.)*(1.-smoothstep(.025,.10,footprint.x));
              panel.rgb=mix(panel.rgb,vec3(.62,.54,.42)*folds,glass*blind*close*.68);
            }
            panel.rgb*=1.-glass*(.29+.33*choice);
            float sheen=(.13+.26*grazing)*glass*panel.a*fade;
            if(recess>0.) {
              vec2 edge=vec2((min(columnU,1.-columnU)-.05)*width,bottom+.95*height-local.y);
              float shade=min(smoothstep(.014,.11,edge.x),smoothstep(.044,.23,edge.y));
              float reveal=mix(1.,.37+.63*shade,recess);
              panel.rgb*=reveal;
              sheen*=reveal;
              panel.rgb+=vec3(.18,.17,.15)*recess*(1.-smoothstep(.02,.046,local.y-bottom-.064*height));
            }
            totalEmissiveRadiance+=reflected*sheen*mix(.37,1.,daylight);
            paint=mix(paint,panel.rgb,panel.a*fade);
            facadeRoughness=mix(facadeRoughness,.31,glass*panel.a*fade);
            vec3 lit=mix(vec3(.96,.57,.25),vec3(.63,.79,.87),step(3.5,family));
            totalEmissiveRadiance+=lit*glass*panel.a*occupied*fade*fieldEvening*.59;
          }
        }
      }
    }
    diffuseColor.rgb=paint;
  `;
}
