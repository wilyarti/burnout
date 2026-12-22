#ifndef SDL2_DYN_H
#define SDL2_DYN_H

/* Lightweight runtime dlopen() loader for libSDL2-2.0.so.0.
 * Allows cross-compiling aarch64 binaries for R36S (ArkOS/AmberELEC/Rocknix/PortMaster)
 * with zero bundled shared libraries and zero ABI mismatch across firmwares. */

#include <stdint.h>
#include <stdio.h>
#include <dlfcn.h>

#define SDL_INIT_VIDEO          0x00000020u
#define SDL_INIT_AUDIO          0x00000010u
#define SDL_INIT_JOYSTICK       0x00000200u
#define SDL_INIT_GAMECONTROLLER 0x00002000u

#define SDL_WINDOWPOS_CENTERED  0x2FFF0000u
#define SDL_WINDOW_SHOWN        0x00000004u
#define SDL_WINDOW_FULLSCREEN_DESKTOP 0x00001001u

#define SDL_RENDERER_ACCELERATED  0x00000002u
#define SDL_RENDERER_PRESENTVSYNC 0x00000004u

#define SDL_PIXELFORMAT_ARGB8888 0x16362004u
#define SDL_TEXTUREACCESS_STREAMING 1

#define AUDIO_F32SYS 0x8120u

#define SDL_QUIT                   0x100u
#define SDL_KEYDOWN                0x300u
#define SDL_KEYUP                  0x301u
#define SDL_JOYAXISMOTION          0x600u
#define SDL_JOYHATMOTION           0x602u
#define SDL_JOYBUTTONDOWN          0x603u
#define SDL_JOYBUTTONUP            0x604u
#define SDL_JOYDEVICEADDED         0x605u
#define SDL_CONTROLLERAXISMOTION   0x650u
#define SDL_CONTROLLERBUTTONDOWN   0x651u
#define SDL_CONTROLLERBUTTONUP     0x652u
#define SDL_CONTROLLERDEVICEADDED  0x653u

#define SDL_HAT_UP    0x01
#define SDL_HAT_RIGHT 0x02
#define SDL_HAT_DOWN  0x04
#define SDL_HAT_LEFT  0x08

/* SDL_GameControllerAxis */
#define SDL_CONTROLLER_AXIS_TRIGGERLEFT  4
#define SDL_CONTROLLER_AXIS_TRIGGERRIGHT 5

/* SDL_GameControllerButton */
#define SDL_CONTROLLER_BUTTON_A             0
#define SDL_CONTROLLER_BUTTON_B             1
#define SDL_CONTROLLER_BUTTON_X             2
#define SDL_CONTROLLER_BUTTON_Y             3
#define SDL_CONTROLLER_BUTTON_BACK          4
#define SDL_CONTROLLER_BUTTON_GUIDE         5
#define SDL_CONTROLLER_BUTTON_START         6
#define SDL_CONTROLLER_BUTTON_LEFTSHOULDER  9
#define SDL_CONTROLLER_BUTTON_RIGHTSHOULDER 10
#define SDL_CONTROLLER_BUTTON_DPAD_UP       11
#define SDL_CONTROLLER_BUTTON_DPAD_DOWN     12
#define SDL_CONTROLLER_BUTTON_DPAD_LEFT     13
#define SDL_CONTROLLER_BUTTON_DPAD_RIGHT    14

/* SDL_Keycode */
#define SDLK_RETURN    13
#define SDLK_ESCAPE    27
#define SDLK_BACKSPACE 8
#define SDLK_SPACE     32
#define SDLK_a         'a'
#define SDLK_b         'b'
#define SDLK_e         'e'
#define SDLK_l         'l'
#define SDLK_m         'm'
#define SDLK_q         'q'
#define SDLK_r         'r'
#define SDLK_x         'x'
#define SDLK_z         'z'
#define SDLK_RIGHT     0x4000004Fu
#define SDLK_LEFT      0x40000050u
#define SDLK_DOWN      0x40000051u
#define SDLK_UP        0x40000052u

typedef struct SDL_Window SDL_Window;
typedef struct SDL_Renderer SDL_Renderer;
typedef struct SDL_Texture SDL_Texture;
typedef struct SDL_Joystick SDL_Joystick;
typedef struct SDL_GameController SDL_GameController;
typedef uint32_t SDL_AudioDeviceID;

typedef struct {
  int x, y, w, h;
} SDL_Rect;

typedef void (*SDL_AudioCallback)(void *userdata, uint8_t *stream, int len);

typedef struct {
  int freq;
  uint16_t format;
  uint8_t channels;
  uint8_t silence;
  uint16_t samples;
  uint16_t padding;
  uint32_t size;
  SDL_AudioCallback callback;
  void *userdata;
} SDL_AudioSpec;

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
} SDL_ControllerAxisEvent;

typedef struct {
  uint32_t type;
  uint32_t timestamp;
  int32_t which;
  uint8_t button;
  uint8_t state;
  uint8_t padding1, padding2;
} SDL_ControllerButtonEvent;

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
} SDL_ControllerDeviceEvent;

typedef union {
  uint32_t type;
  SDL_KeyboardEvent key;
  SDL_ControllerAxisEvent caxis;
  SDL_ControllerButtonEvent cbutton;
  SDL_ControllerDeviceEvent cdevice;
  SDL_JoyButtonEvent jbutton;
  SDL_JoyHatEvent jhat;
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
  SDL_AudioDeviceID (*OpenAudioDevice)(const char *dev, int iscapture, const SDL_AudioSpec *desired, SDL_AudioSpec *obtained, int allowed_changes);
  void (*PauseAudioDevice)(SDL_AudioDeviceID dev, int pause_on);
  void (*CloseAudioDevice)(SDL_AudioDeviceID dev);
  int (*NumJoysticks)(void);
  int (*IsGameController)(int idx);
  SDL_GameController *(*GameControllerOpen)(int idx);
  SDL_Joystick *(*JoystickOpen)(int idx);
  int32_t (*JoystickInstanceID)(SDL_Joystick *j);
  SDL_Joystick *(*GameControllerGetJoystick)(SDL_GameController *c);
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
  LOAD_SYM(OpenAudioDevice, "SDL_OpenAudioDevice");
  LOAD_SYM(PauseAudioDevice, "SDL_PauseAudioDevice");
  LOAD_SYM(CloseAudioDevice, "SDL_CloseAudioDevice");
  LOAD_SYM(NumJoysticks, "SDL_NumJoysticks");
  LOAD_SYM(IsGameController, "SDL_IsGameController");
  LOAD_SYM(GameControllerOpen, "SDL_GameControllerOpen");
  LOAD_SYM(JoystickOpen, "SDL_JoystickOpen");
  LOAD_SYM(JoystickInstanceID, "SDL_JoystickInstanceID");
  LOAD_SYM(GameControllerGetJoystick, "SDL_GameControllerGetJoystick");
#undef LOAD_SYM
  return 1;
}

#endif /* SDL2_DYN_H */
