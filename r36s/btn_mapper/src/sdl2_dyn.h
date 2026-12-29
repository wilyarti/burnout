#ifndef SDL2_DYN_H
#define SDL2_DYN_H

/* Runtime dlopen() loader for libSDL2-2.0.so.0 (zero cross-sysroot deps for R36S ARM64). */

#include <stdint.h>
#include <stdio.h>
#include <dlfcn.h>

#define SDL_INIT_VIDEO          0x00000020u
#define SDL_INIT_JOYSTICK       0x00000200u
#define SDL_INIT_GAMECONTROLLER 0x00002000u

#define SDL_WINDOWPOS_CENTERED        0x2FFF0000u
#define SDL_WINDOW_SHOWN              0x00000004u
#define SDL_WINDOW_FULLSCREEN_DESKTOP 0x00001001u

#define SDL_RENDERER_ACCELERATED  0x00000002u
#define SDL_RENDERER_PRESENTVSYNC 0x00000004u

#define SDL_PIXELFORMAT_ARGB8888    0x16362004u
#define SDL_TEXTUREACCESS_STREAMING 1

#define SDL_QUIT           0x100u
#define SDL_KEYDOWN        0x300u
#define SDL_KEYUP          0x301u
#define SDL_JOYAXISMOTION  0x600u
#define SDL_JOYHATMOTION   0x602u
#define SDL_JOYBUTTONDOWN  0x603u
#define SDL_JOYBUTTONUP    0x604u
#define SDL_JOYDEVICEADDED 0x605u

#define SDL_HAT_CENTERED 0x00
#define SDL_HAT_UP       0x01
#define SDL_HAT_RIGHT    0x02
#define SDL_HAT_DOWN     0x04
#define SDL_HAT_LEFT     0x08

#define SDLK_ESCAPE 27

typedef struct SDL_Window SDL_Window;
typedef struct SDL_Renderer SDL_Renderer;
typedef struct SDL_Texture SDL_Texture;
typedef struct SDL_Joystick SDL_Joystick;

typedef struct { int x, y, w, h; } SDL_Rect;

typedef struct {
  uint32_t scancode;
  int32_t sym;
  uint16_t mod;
  uint32_t unused;
} SDL_Keysym;

typedef struct {
  uint32_t type;
  uint32_t timestamp;
  uint32_t windowID;
  uint8_t state;
  uint8_t repeat;
  uint8_t padding2, padding3;
  SDL_Keysym keysym;
} SDL_KeyboardEvent;

typedef struct {
  uint32_t type;
  uint32_t timestamp;
  int32_t which;
  uint8_t axis;
  uint8_t padding1, padding2, padding3;
  int16_t value;
  uint16_t padding4;
} SDL_JoyAxisEvent;

typedef struct {
  uint32_t type;
  uint32_t timestamp;
  int32_t which;
  uint8_t hat;
  uint8_t value;
  uint8_t padding1, padding2;
} SDL_JoyHatEvent;

typedef struct {
  uint32_t type;
  uint32_t timestamp;
  int32_t which;
  uint8_t button;
  uint8_t state;
  uint8_t padding1, padding2;
} SDL_JoyButtonEvent;

typedef struct {
  uint32_t type;
  uint32_t timestamp;
  int32_t which;
} SDL_JoyDeviceEvent;

typedef union {
  uint32_t type;
  SDL_KeyboardEvent key;
  SDL_JoyAxisEvent jaxis;
  SDL_JoyButtonEvent jbutton;
  SDL_JoyHatEvent jhat;
  SDL_JoyDeviceEvent jdevice;
  uint8_t padding[56];
} SDL_Event;

typedef struct {
  void *lib;
  int (*Init)(uint32_t flags);
  void (*Quit)(void);
  const char *(*GetError)(void);
  int (*SetHint)(const char *name, const char *value);
  SDL_Window *(*CreateWindow)(const char *title, int x, int y, int w, int h, uint32_t flags);
  void (*DestroyWindow)(SDL_Window *w);
  SDL_Renderer *(*CreateRenderer)(SDL_Window *w, int idx, uint32_t flags);
  void (*DestroyRenderer)(SDL_Renderer *r);
  int (*RenderSetLogicalSize)(SDL_Renderer *r, int w, int h);
  int (*SetRenderDrawColor)(SDL_Renderer *r, uint8_t cr, uint8_t cg, uint8_t cb, uint8_t ca);
  int (*RenderClear)(SDL_Renderer *r);
  int (*RenderCopy)(SDL_Renderer *r, SDL_Texture *t, const SDL_Rect *sr, const SDL_Rect *dr);
  void (*RenderPresent)(SDL_Renderer *r);
  SDL_Texture *(*CreateTexture)(SDL_Renderer *r, uint32_t fmt, int access, int w, int h);
  void (*DestroyTexture)(SDL_Texture *t);
  int (*UpdateTexture)(SDL_Texture *t, const SDL_Rect *rect, const void *pixels, int pitch);
  int (*PollEvent)(SDL_Event *ev);
  uint32_t (*GetTicks)(void);
  void (*Delay)(uint32_t ms);
  int (*ShowCursor)(int toggle);
  int (*NumJoysticks)(void);
  SDL_Joystick *(*JoystickOpen)(int idx);
  int32_t (*JoystickInstanceID)(SDL_Joystick *j);
  const char *(*JoystickName)(SDL_Joystick *j);
  int (*JoystickNumButtons)(SDL_Joystick *j);
  int (*JoystickNumAxes)(SDL_Joystick *j);
  int (*JoystickNumHats)(SDL_Joystick *j);
  int16_t (*JoystickGetAxis)(SDL_Joystick *j, int axis);
} sdl2_api_t;

static sdl2_api_t S;

static int sdl2_load(void) {
  S.lib = dlopen("libSDL2-2.0.so.0", RTLD_LAZY);
  if (!S.lib) S.lib = dlopen("libSDL2.so", RTLD_LAZY);
  if (!S.lib) {
    fprintf(stderr, "Failed to load libSDL2-2.0.so.0: %s\n", dlerror());
    return 0;
  }
#define LOAD_SYM(field, name) do { \
    *(void **)(&S.field) = dlsym(S.lib, name); \
    if (!S.field) { fprintf(stderr, "Missing SDL2 symbol: %s\n", name); return 0; } \
  } while (0)

  LOAD_SYM(Init, "SDL_Init");
  LOAD_SYM(Quit, "SDL_Quit");
  LOAD_SYM(GetError, "SDL_GetError");
  LOAD_SYM(SetHint, "SDL_SetHint");
  LOAD_SYM(CreateWindow, "SDL_CreateWindow");
  LOAD_SYM(DestroyWindow, "SDL_DestroyWindow");
  LOAD_SYM(CreateRenderer, "SDL_CreateRenderer");
  LOAD_SYM(DestroyRenderer, "SDL_DestroyRenderer");
  LOAD_SYM(RenderSetLogicalSize, "SDL_RenderSetLogicalSize");
  LOAD_SYM(SetRenderDrawColor, "SDL_SetRenderDrawColor");
  LOAD_SYM(RenderClear, "SDL_RenderClear");
  LOAD_SYM(RenderCopy, "SDL_RenderCopy");
  LOAD_SYM(RenderPresent, "SDL_RenderPresent");
  LOAD_SYM(CreateTexture, "SDL_CreateTexture");
  LOAD_SYM(DestroyTexture, "SDL_DestroyTexture");
  LOAD_SYM(UpdateTexture, "SDL_UpdateTexture");
  LOAD_SYM(PollEvent, "SDL_PollEvent");
  LOAD_SYM(GetTicks, "SDL_GetTicks");
  LOAD_SYM(Delay, "SDL_Delay");
  LOAD_SYM(ShowCursor, "SDL_ShowCursor");
  LOAD_SYM(NumJoysticks, "SDL_NumJoysticks");
  LOAD_SYM(JoystickOpen, "SDL_JoystickOpen");
  LOAD_SYM(JoystickInstanceID, "SDL_JoystickInstanceID");
  LOAD_SYM(JoystickName, "SDL_JoystickName");
  LOAD_SYM(JoystickNumButtons, "SDL_JoystickNumButtons");
  LOAD_SYM(JoystickNumAxes, "SDL_JoystickNumAxes");
  LOAD_SYM(JoystickNumHats, "SDL_JoystickNumHats");
  LOAD_SYM(JoystickGetAxis, "SDL_JoystickGetAxis");
#undef LOAD_SYM
  return 1;
}

#endif /* SDL2_DYN_H */
