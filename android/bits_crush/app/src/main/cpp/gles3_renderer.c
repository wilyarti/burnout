/* BURNOUT: BITS CRUSH — Native OpenGL ES 3.0 Multi-Pass Over-The-Top GPU Juice Renderer.
 * Zero malloc: all GL handles live in static bc_gl_t g_gl.
 * Uses identical GLSL ES 3.00 shaders as WebGL2 (HDR Bloom + Shockwave Warp + Chromatic Aberration).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

#include "gles3_renderer.h"
#include <GLES3/gl3.h>
#include <android/log.h>
#include <string.h>

#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, "BitsCrushGL", __VA_ARGS__)

typedef struct {
  GLuint fbo;
  GLuint tex;
  int    w, h;
} bc_rt_t;

typedef struct {
  int    ready;
  int    w, h;
  GLuint prog_bg, prog_quad, prog_bright, prog_blur, prog_comp;
  GLuint fs_vao, quad_vao, corner_vbo, inst_vbo;
  bc_rt_t rt_scene, rt_bloom_a, rt_bloom_b;
  /* Cached uniform locations */
  GLint u_bg_time, u_bg_field, u_bg_danger, u_bg_shake, u_bg_fever, u_bg_freeze, u_bg_beat, u_bg_boss;
  GLint u_q_field, u_q_shake, u_q_time;
  GLint u_br_tex, u_bl_tex, u_bl_dir;
  GLint u_c_scene, u_c_bloom, u_c_time, u_c_chroma, u_c_fever, u_c_beat, u_c_shock, u_c_flash;
} bc_gl_t;

static bc_gl_t g_gl;

static const char *k_vs_fs =
  "#version 300 es\n"
  "precision highp float;\n"
  "out vec2 v_uv;\n"
  "void main(){\n"
  "  vec2 p=vec2((gl_VertexID==1)?3.0:-1.0,(gl_VertexID==2)?3.0:-1.0);\n"
  "  v_uv=p*0.5+0.5;\n"
  "  gl_Position=vec4(p,0.0,1.0);\n"
  "}\n";

static const char *k_fs_bg =
  "#version 300 es\n"
  "precision highp float;\n"
  "in vec2 v_uv; out vec4 fragColor;\n"
  "uniform float u_time; uniform vec2 u_field; uniform float u_danger_y;\n"
  "uniform vec2 u_shake; uniform float u_fever; uniform float u_freeze;\n"
  "uniform float u_beat; uniform float u_boss;\n"
  "vec3 hsv2rgb(vec3 c){vec3 p=abs(fract(c.xxx+vec3(1.0,2.0/3.0,1.0/3.0))*6.0-3.0);"
  "return c.z*mix(vec3(1.0),clamp(p-1.0,0.0,1.0),c.y);}\n"
  "float hash21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}\n"
  "void main(){\n"
  "  vec2 uv=v_uv;\n"
  "  vec2 fp=vec2(uv.x*u_field.x,(1.0-uv.y)*u_field.y)-u_shake;\n"
  "  vec3 col=mix(vec3(0.055,0.018,0.135),vec3(0.012,0.006,0.036),smoothstep(0.0,0.85,uv.y));\n"
  "  float dCore=length(vec2((uv.x-0.5)*1.45,uv.y));\n"
  "  col+=mix(vec3(0.95,0.22,0.72),vec3(1.0,0.84,0.22),u_fever)*exp(-dCore*4.2)*(0.24+u_beat*0.32);\n"
  "  vec2 gc=uv-vec2(0.5,0.46); float gd=length(gc);\n"
  "  float grav=1.0+(0.16+u_fever*0.26)/(0.26+gd*gd*3.1);\n"
  "  vec2 gUv=vec2(0.5,0.46)+gc*grav;\n"
  "  float gx=(gUv.x-0.5)*10.5; float gy=gUv.y*9.0-u_time*(0.85+u_fever*2.2);\n"
  "  float grid=max(smoothstep(0.042,0.0,abs(fract(gx)-0.5)),smoothstep(0.042,0.0,abs(fract(gy)-0.5)))*smoothstep(0.98,0.08,uv.y)*0.36;\n"
  "  vec3 gridCol=mix(vec3(0.32,0.16,0.92),hsv2rgb(vec3(fract(u_time*0.28+uv.y*0.35),0.88,1.0)),u_fever);\n"
  "  col+=gridCol*grid*(0.9+u_beat*0.65);\n"
  "  for(int layer=0;layer<2;layer++){\n"
  "    float fl=float(layer+1);\n"
  "    vec2 suv=uv*vec2(16.0+fl*10.0,22.0+fl*10.0);\n"
  "    suv.y+=u_time*(0.38+fl*0.46)*(1.0+u_fever*2.2);\n"
  "    vec2 id=floor(suv); vec2 gv=fract(suv)-0.5; float rnd=hash21(id+fl*19.7);\n"
  "    if(rnd>0.78){\n"
  "      vec2 off=vec2(hash21(id+3.1)-0.5,hash21(id+9.7)-0.5)*0.5;\n"
  "      float star=exp(-length(gv-off)*15.0)*(0.45+0.55*sin(u_time*5.0+rnd*20.0));\n"
  "      col+=vec3(0.72,0.90,1.0)*star*0.85;\n"
  "    }\n"
  "  }\n"
  "  if(u_fever>0.05){\n"
  "    vec2 c=uv-vec2(0.5,0.42); float ang=atan(c.y,c.x); float rad=length(c);\n"
  "    float st=pow(max(0.0,sin(ang*26.0+u_time*6.0)),6.0);\n"
  "    float mv=fract(rad*4.0-u_time*3.2);\n"
  "    float bm=st*smoothstep(0.0,0.35,mv)*smoothstep(1.0,0.5,mv)*smoothstep(0.08,0.55,rad);\n"
  "    col+=hsv2rgb(vec3(fract(ang/6.283185+u_time*0.4),0.9,1.0))*bm*u_fever*0.72;\n"
  "  }\n"
  "  float dD=abs(fp.y-u_danger_y);\n"
  "  float dash=step(0.35,fract((fp.x+u_time*55.0)/22.0));\n"
  "  vec3 dCol=mix(vec3(1.0,0.22,0.55),vec3(1.0,0.85,0.22),u_boss*(0.5+0.5*sin(u_time*12.0)));\n"
  "  col+=dCol*(exp(-dD*0.55)*(0.55+0.45*dash)*1.45+exp(-dD*0.09)*0.32)*(1.0+u_beat*0.5);\n"
  "  if(u_boss>0.01){float e=smoothstep(0.35,0.98,length((uv-0.5)*vec2(1.4,1.15)));col+=vec3(1.0,0.16,0.38)*e*u_boss*(0.55+0.45*sin(u_time*9.0))*0.42;}\n"
  "  if(u_freeze>0.01){float e=smoothstep(0.25,0.95,length((uv-0.5)*vec2(1.45,1.15)));col=mix(col,vec3(0.04,0.22,0.40),u_freeze*0.28);col+=vec3(0.25,0.88,1.0)*e*0.45*u_freeze;}\n"
  "  fragColor=vec4(col,1.0);\n"
  "}\n";

static const char *k_vs_quad =
  "#version 300 es\n"
  "precision highp float;\n"
  "layout(location=0) in vec2 a_corner;\n"
  "layout(location=1) in vec4 i_rect;\n"
  "layout(location=2) in vec4 i_color;\n"
  "layout(location=3) in vec4 i_meta;\n"
  "uniform vec2 u_field; uniform vec2 u_shake;\n"
  "out vec2 v_local; out vec4 v_color; out vec4 v_meta; out vec2 v_size;\n"
  "void main(){\n"
  "  float c=cos(i_meta.y), s=sin(i_meta.y);\n"
  "  vec2 sc=a_corner*i_rect.zw;\n"
  "  vec2 rot=vec2(sc.x*c-sc.y*s, sc.x*s+sc.y*c);\n"
  "  vec2 fp=i_rect.xy+rot+u_shake;\n"
  "  gl_Position=vec4((fp.x/u_field.x)*2.0-1.0, 1.0-(fp.y/u_field.y)*2.0, 0.0, 1.0);\n"
  "  v_local=a_corner*2.0; v_color=i_color; v_meta=i_meta; v_size=i_rect.zw;\n"
  "}\n";

static const char *k_fs_quad =
  "#version 300 es\n"
  "precision highp float;\n"
  "in vec2 v_local; in vec4 v_color; in vec4 v_meta; in vec2 v_size;\n"
  "out vec4 fragColor; uniform float u_time;\n"
  "float sdRoundBox(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return min(max(q.x,q.y),0.0)+length(max(q,0.0))-r;}\n"
  "float sdStar5(vec2 p,float r,float rf){const vec2 k1=vec2(0.809017,-0.587785),k2=vec2(-0.809017,-0.587785);"
  "p.x=abs(p.x);p-=2.0*max(dot(k1,p),0.0)*k1;p-=2.0*max(dot(k2,p),0.0)*k2;p.x=abs(p.x);p.y-=r;"
  "vec2 ba=rf*vec2(-k1.y,k1.x)-vec2(0.0,1.0);float h=clamp(dot(p,ba)/dot(ba,ba),0.0,r);"
  "return length(p-ba*h)*sign(p.y*ba.x-p.x*ba.y);}\n"
  "void main(){\n"
  "  int kind=int(v_meta.x+0.5); float p0=v_meta.z; float p1=v_meta.w;\n"
  "  vec3 base=v_color.rgb; float alpha=v_color.a;\n"
  "  if(kind==0){\n"
  "    vec2 px=v_local*(v_size*0.5); vec2 hs=v_size*0.5-vec2(2.0);\n"
  "    float d=sdRoundBox(px,hs,min(13.0,hs.y*0.65)); if(d>3.5) discard;\n"
  "    float bm=1.0-smoothstep(-1.0,1.0,d); float bd=smoothstep(2.2,0.0,abs(d));\n"
  "    float og=exp(-max(d,0.0)*0.65)*0.55;\n"
  "    vec3 dc=mix(vec3(0.08,0.03,0.16),base*0.42,clamp(0.5-v_local.y*0.5,0.0,1.0));\n"
  "    float gls=smoothstep(0.18,0.85,-v_local.y)*smoothstep(0.95,0.65,abs(v_local.x))*0.42;\n"
  "    float shm=(p1>0.5)?smoothstep(0.16,0.0,abs(fract(v_local.x*0.65-u_time*1.4)-0.5))*0.55:0.0;\n"
  "    vec3 c=dc+base*(0.28+p0*0.25)+vec3(1.0)*(gls+shm)+(base*1.65+vec3(0.35))*bd*(1.1+p0*0.45);\n"
  "    fragColor=vec4(c*bm+base*1.45*og*(1.0-bm), max(bm,og*0.85)*alpha); return;\n"
  "  }\n"
  "  if(kind==1){\n"
  "    float dy=abs(v_local.y); float core=exp(-dy*dy*14.0); float halo=exp(-dy*3.0);\n"
  "    float ef=smoothstep(1.0,0.88,abs(v_local.x));\n"
  "    fragColor=vec4((base*1.8*halo+vec3(1.35)*core), clamp((halo*0.85+core)*ef*alpha,0.0,1.0)); return;\n"
  "  }\n"
  "  if(kind==2){\n"
  "    float b=exp(-pow((length(v_local)-0.86)*11.0,2.0)); if(b<0.01) discard;\n"
  "    fragColor=vec4(base*1.9+vec3(0.45)*b, b*alpha); return;\n"
  "  }\n"
  "  if(kind==3){\n"
  "    float d=abs(v_local.x)*1.15+abs(v_local.y)*0.82; if(d>1.0) discard;\n"
  "    fragColor=vec4(base*1.55+vec3(0.75)*(1.0-smoothstep(0.0,0.55,d)), (1.0-smoothstep(0.75,1.0,d))*alpha); return;\n"
  "  }\n"
  "  if(kind==4){\n"
  "    float d=sdStar5(v_local,0.82,0.42); if(d>0.18) discard;\n"
  "    fragColor=vec4(base*1.65+vec3(0.95)*exp(-length(v_local)*3.2), (1.0-smoothstep(-0.04,0.08,d))*alpha); return;\n"
  "  }\n"
  "  if(kind==5){\n"
  "    float sp=max(0.24,abs(cos(u_time*14.0+p0*9.0))); vec2 cp=vec2(v_local.x/sp,v_local.y);\n"
  "    float r=length(cp); if(r>1.0) discard;\n"
  "    float gl=smoothstep(0.45,0.0,length(cp-vec2(-0.28,-0.32)));\n"
  "    fragColor=vec4(vec3(1.0,0.84,0.18)*1.45+vec3(1.0,0.96,0.65)*gl*0.9, (1.0-smoothstep(0.84,1.0,r))*alpha); return;\n"
  "  }\n"
  "  if(kind==6){\n"
  "    vec2 px=v_local*(v_size*0.5); float d=sdRoundBox(px,v_size*0.5-vec2(4.0),16.0);\n"
  "    float rg=exp(-abs(d)*0.55); if(rg<0.02) discard;\n"
  "    float ds=0.55+0.45*sin(atan(v_local.y,v_local.x)*8.0+u_time*8.0);\n"
  "    fragColor=vec4(mix(vec3(0.0,1.0,0.92),vec3(1.0,0.88,0.22),0.5+0.5*sin(u_time*6.0))*1.65, rg*ds*alpha); return;\n"
  "  }\n"
  "  float r=length(v_local); if(r>1.0) discard;\n"
  "  float gl=exp(-r*2.4); fragColor=vec4(base*1.65*gl+vec3(1.2)*exp(-r*r*5.0), gl*alpha);\n"
  "}\n";

static const char *k_fs_bright =
  "#version 300 es\n"
  "precision highp float;\n"
  "in vec2 v_uv; out vec4 fragColor; uniform sampler2D u_tex;\n"
  "void main(){vec3 c=texture(u_tex,v_uv).rgb;float l=dot(c,vec3(0.2126,0.7152,0.0722));"
  "fragColor=vec4(c*smoothstep(0.58,1.15,l)*1.25,1.0);}\n";

static const char *k_fs_blur =
  "#version 300 es\n"
  "precision highp float;\n"
  "in vec2 v_uv; out vec4 fragColor; uniform sampler2D u_tex; uniform vec2 u_dir;\n"
  "void main(){\n"
  "  vec3 s=texture(u_tex,v_uv).rgb*0.227027;\n"
  "  s+=texture(u_tex,v_uv+u_dir*1.384615).rgb*0.316216;\n"
  "  s+=texture(u_tex,v_uv-u_dir*1.384615).rgb*0.316216;\n"
  "  s+=texture(u_tex,v_uv+u_dir*3.230769).rgb*0.070270;\n"
  "  s+=texture(u_tex,v_uv-u_dir*3.230769).rgb*0.070270;\n"
  "  fragColor=vec4(s,1.0);\n"
  "}\n";

static const char *k_fs_comp =
  "#version 300 es\n"
  "precision highp float;\n"
  "in vec2 v_uv; out vec4 fragColor;\n"
  "uniform sampler2D u_scene; uniform sampler2D u_bloom;\n"
  "uniform float u_time; uniform float u_chroma; uniform float u_fever;\n"
  "uniform float u_beat; uniform vec3 u_shock; uniform float u_flash;\n"
  "vec3 aces(vec3 x){return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0);}\n"
  "void main(){\n"
  "  vec2 uv=v_uv;\n"
  "  if(u_shock.z>0.001 && u_shock.z<0.999){\n"
  "    vec2 d=uv-vec2(u_shock.x,1.0-u_shock.y); float dist=length(d);\n"
  "    float band=exp(-pow((dist-u_shock.z*0.85)*14.0,2.0));\n"
  "    uv+=normalize(d+vec2(0.0001))*(1.0-u_shock.z)*0.032*band;\n"
  "  }\n"
  "  vec2 ca=(uv-0.5)*(u_chroma*0.011+u_fever*0.0028+u_beat*0.0014);\n"
  "  vec3 sc=vec3(texture(u_scene,uv+ca).r, texture(u_scene,uv).g, texture(u_scene,uv-ca).b);\n"
  "  vec3 bl=texture(u_bloom,uv).rgb;\n"
  "  vec3 col=sc+bl*(0.95+u_fever*0.45+u_beat*0.25)+vec3(1.0,0.92,0.78)*u_flash*0.34;\n"
  "  col=aces(col)*(0.975+0.025*sin(uv.y*540.0+u_time*4.0));\n"
  "  fragColor=vec4(col,1.0);\n"
  "}\n";

static GLuint compile_sh(GLenum type, const char *src) {
  GLuint s = glCreateShader(type);
  glShaderSource(s, 1, &src, NULL);
  glCompileShader(s);
  GLint ok = 0;
  glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
  if (!ok) {
    char buf[256];
    glGetShaderInfoLog(s, sizeof(buf), NULL, buf);
    LOGE("Shader compile failed: %s", buf);
    glDeleteShader(s);
    return 0;
  }
  return s;
}

static GLuint link_prog(const char *vs_src, const char *fs_src) {
  GLuint vs = compile_sh(GL_VERTEX_SHADER, vs_src);
  GLuint fs = compile_sh(GL_FRAGMENT_SHADER, fs_src);
  if (!vs || !fs) return 0;
  GLuint p = glCreateProgram();
  glAttachShader(p, vs);
  glAttachShader(p, fs);
  glLinkProgram(p);
  glDeleteShader(vs);
  glDeleteShader(fs);
  GLint ok = 0;
  glGetProgramiv(p, GL_LINK_STATUS, &ok);
  if (!ok) {
    glDeleteProgram(p);
    return 0;
  }
  return p;
}

static void init_rt(bc_rt_t *rt, int w, int h) {
  if (rt->fbo) { glDeleteFramebuffers(1, &rt->fbo); glDeleteTextures(1, &rt->tex); }
  rt->w = w; rt->h = h;
  glGenTextures(1, &rt->tex);
  glBindTexture(GL_TEXTURE_2D, rt->tex);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, NULL);
  glGenFramebuffers(1, &rt->fbo);
  glBindFramebuffer(GL_FRAMEBUFFER, rt->fbo);
  glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, rt->tex, 0);
  glBindFramebuffer(GL_FRAMEBUFFER, 0);
}

void bc_gl_init(void) {
  memset(&g_gl, 0, sizeof(g_gl));
  g_gl.prog_bg     = link_prog(k_vs_fs, k_fs_bg);
  g_gl.prog_quad   = link_prog(k_vs_quad, k_fs_quad);
  g_gl.prog_bright = link_prog(k_vs_fs, k_fs_bright);
  g_gl.prog_blur   = link_prog(k_vs_fs, k_fs_blur);
  g_gl.prog_comp   = link_prog(k_vs_fs, k_fs_comp);
  if (!g_gl.prog_bg || !g_gl.prog_quad || !g_gl.prog_bright || !g_gl.prog_blur || !g_gl.prog_comp) return;

  glGenVertexArrays(1, &g_gl.fs_vao);
  glGenVertexArrays(1, &g_gl.quad_vao);
  glBindVertexArray(g_gl.quad_vao);

  static const float k_corners[12] = {
    -0.5f, -0.5f,  0.5f, -0.5f, -0.5f,  0.5f,
     0.5f, -0.5f,  0.5f,  0.5f, -0.5f,  0.5f
  };
  glGenBuffers(1, &g_gl.corner_vbo);
  glBindBuffer(GL_ARRAY_BUFFER, g_gl.corner_vbo);
  glBufferData(GL_ARRAY_BUFFER, sizeof(k_corners), k_corners, GL_STATIC_DRAW);
  glEnableVertexAttribArray(0);
  glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 8, (void *)0);

  glGenBuffers(1, &g_gl.inst_vbo);
  glBindBuffer(GL_ARRAY_BUFFER, g_gl.inst_vbo);
  glBufferData(GL_ARRAY_BUFFER, (GLsizeiptr)(BC_MAX_QUADS * sizeof(bc_quad_t)), NULL, GL_DYNAMIC_DRAW);
  for (GLuint loc = 1; loc <= 3; loc++) {
    glEnableVertexAttribArray(loc);
    glVertexAttribPointer(loc, 4, GL_FLOAT, GL_FALSE, (GLsizei)sizeof(bc_quad_t), (void *)(uintptr_t)((loc - 1) * 16));
    glVertexAttribDivisor(loc, 1);
  }
  glBindVertexArray(0);

  g_gl.u_bg_time   = glGetUniformLocation(g_gl.prog_bg, "u_time");
  g_gl.u_bg_field  = glGetUniformLocation(g_gl.prog_bg, "u_field");
  g_gl.u_bg_danger = glGetUniformLocation(g_gl.prog_bg, "u_danger_y");
  g_gl.u_bg_shake  = glGetUniformLocation(g_gl.prog_bg, "u_shake");
  g_gl.u_bg_fever  = glGetUniformLocation(g_gl.prog_bg, "u_fever");
  g_gl.u_bg_freeze = glGetUniformLocation(g_gl.prog_bg, "u_freeze");
  g_gl.u_bg_beat   = glGetUniformLocation(g_gl.prog_bg, "u_beat");
  g_gl.u_bg_boss   = glGetUniformLocation(g_gl.prog_bg, "u_boss");

  g_gl.u_q_field   = glGetUniformLocation(g_gl.prog_quad, "u_field");
  g_gl.u_q_shake   = glGetUniformLocation(g_gl.prog_quad, "u_shake");
  g_gl.u_q_time    = glGetUniformLocation(g_gl.prog_quad, "u_time");

  g_gl.u_br_tex    = glGetUniformLocation(g_gl.prog_bright, "u_tex");
  g_gl.u_bl_tex    = glGetUniformLocation(g_gl.prog_blur, "u_tex");
  g_gl.u_bl_dir    = glGetUniformLocation(g_gl.prog_blur, "u_dir");

  g_gl.u_c_scene   = glGetUniformLocation(g_gl.prog_comp, "u_scene");
  g_gl.u_c_bloom   = glGetUniformLocation(g_gl.prog_comp, "u_bloom");
  g_gl.u_c_time    = glGetUniformLocation(g_gl.prog_comp, "u_time");
  g_gl.u_c_chroma  = glGetUniformLocation(g_gl.prog_comp, "u_chroma");
  g_gl.u_c_fever   = glGetUniformLocation(g_gl.prog_comp, "u_fever");
  g_gl.u_c_beat    = glGetUniformLocation(g_gl.prog_comp, "u_beat");
  g_gl.u_c_shock   = glGetUniformLocation(g_gl.prog_comp, "u_shock");
  g_gl.u_c_flash   = glGetUniformLocation(g_gl.prog_comp, "u_flash");
  g_gl.ready = 1;
}

void bc_gl_resize(int w, int h) {
  if (!g_gl.ready || w < 64 || h < 64) return;
  g_gl.w = w; g_gl.h = h;
  init_rt(&g_gl.rt_scene, w, h);
  init_rt(&g_gl.rt_bloom_a, w / 2, h / 2);
  init_rt(&g_gl.rt_bloom_b, w / 2, h / 2);
}

void bc_gl_render(const bc_machine_t *m) {
  if (!g_gl.ready || !g_gl.rt_scene.fbo) return;
  const bc_postfx_t *fx = &m->postfx;

  /* Pass 1: Background + Instanced SDF Quads */
  glBindFramebuffer(GL_FRAMEBUFFER, g_gl.rt_scene.fbo);
  glViewport(0, 0, g_gl.rt_scene.w, g_gl.rt_scene.h);
  glDisable(GL_BLEND);
  glUseProgram(g_gl.prog_bg);
  glUniform1f(g_gl.u_bg_time, fx->time_sec);
  glUniform2f(g_gl.u_bg_field, fx->field_w, fx->field_h);
  glUniform1f(g_gl.u_bg_danger, fx->danger_y);
  glUniform2f(g_gl.u_bg_shake, fx->shake_x, fx->shake_y);
  glUniform1f(g_gl.u_bg_fever, fx->fever_amt);
  glUniform1f(g_gl.u_bg_freeze, fx->freeze_amt);
  glUniform1f(g_gl.u_bg_beat, fx->beat_pulse);
  glUniform1f(g_gl.u_bg_boss, fx->boss_amt);
  glBindVertexArray(g_gl.fs_vao);
  glDrawArrays(GL_TRIANGLES, 0, 3);

  if (m->quad_count > 0u) {
    uint32_t n = m->quad_count > BC_MAX_QUADS ? BC_MAX_QUADS : m->quad_count;
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    glUseProgram(g_gl.prog_quad);
    glUniform2f(g_gl.u_q_field, fx->field_w, fx->field_h);
    glUniform2f(g_gl.u_q_shake, fx->shake_x, fx->shake_y);
    glUniform1f(g_gl.u_q_time, fx->time_sec);
    glBindVertexArray(g_gl.quad_vao);
    glBindBuffer(GL_ARRAY_BUFFER, g_gl.inst_vbo);
    glBufferSubData(GL_ARRAY_BUFFER, 0, (GLsizeiptr)(n * sizeof(bc_quad_t)), m->quads);
    glDrawArraysInstanced(GL_TRIANGLES, 0, 6, (GLsizei)n);
    glDisable(GL_BLEND);
  }

  /* Pass 2: Bright Extract + Separable Bloom */
  glBindFramebuffer(GL_FRAMEBUFFER, g_gl.rt_bloom_a.fbo);
  glViewport(0, 0, g_gl.rt_bloom_a.w, g_gl.rt_bloom_a.h);
  glUseProgram(g_gl.prog_bright);
  glActiveTexture(GL_TEXTURE0);
  glBindTexture(GL_TEXTURE_2D, g_gl.rt_scene.tex);
  glUniform1i(g_gl.u_br_tex, 0);
  glBindVertexArray(g_gl.fs_vao);
  glDrawArrays(GL_TRIANGLES, 0, 3);

  glBindFramebuffer(GL_FRAMEBUFFER, g_gl.rt_bloom_b.fbo);
  glUseProgram(g_gl.prog_blur);
  glBindTexture(GL_TEXTURE_2D, g_gl.rt_bloom_a.tex);
  glUniform1i(g_gl.u_bl_tex, 0);
  glUniform2f(g_gl.u_bl_dir, 1.4f / (float)g_gl.rt_bloom_a.w, 0.0f);
  glDrawArrays(GL_TRIANGLES, 0, 3);

  glBindFramebuffer(GL_FRAMEBUFFER, g_gl.rt_bloom_a.fbo);
  glBindTexture(GL_TEXTURE_2D, g_gl.rt_bloom_b.tex);
  glUniform2f(g_gl.u_bl_dir, 0.0f, 1.4f / (float)g_gl.rt_bloom_a.h);
  glDrawArrays(GL_TRIANGLES, 0, 3);

  /* Pass 3: Post-FX Composite (Shockwave + Chromatic Aberration + Bloom + Flash) */
  glBindFramebuffer(GL_FRAMEBUFFER, 0);
  glViewport(0, 0, g_gl.w, g_gl.h);
  glUseProgram(g_gl.prog_comp);
  glActiveTexture(GL_TEXTURE0);
  glBindTexture(GL_TEXTURE_2D, g_gl.rt_scene.tex);
  glUniform1i(g_gl.u_c_scene, 0);
  glActiveTexture(GL_TEXTURE1);
  glBindTexture(GL_TEXTURE_2D, g_gl.rt_bloom_a.tex);
  glUniform1i(g_gl.u_c_bloom, 1);
  glUniform1f(g_gl.u_c_time, fx->time_sec);
  glUniform1f(g_gl.u_c_chroma, fx->chroma_amt);
  glUniform1f(g_gl.u_c_fever, fx->fever_amt);
  glUniform1f(g_gl.u_c_beat, fx->beat_pulse);
  glUniform3f(g_gl.u_c_shock, fx->shock_x, fx->shock_y, fx->shock_t);
  glUniform1f(g_gl.u_c_flash, fx->flash_amt);
  glDrawArrays(GL_TRIANGLES, 0, 3);
}

void bc_gl_destroy(void) {
  memset(&g_gl, 0, sizeof(g_gl));
}
