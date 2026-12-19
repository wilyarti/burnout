# BURNOUT: BITS CRUSH — Linux Native Desktop Port (C11, raylib 5.5 + miniaudio zero-latency CW).
# Modeled on wilyarti/radio-clock-native.
#
#   cmake -B build -DCMAKE_BUILD_TYPE=Release
#   cmake --build build -j
#   cmake --install build --prefix ~/.local
#   cmake --build build --target uninstall
#
# System raylib is used when pkg-config finds it. -DRAYLIB_LOCAL=ON forces the
# vendored raylib 5.5 into third_party/. If pkg-config has no raylib, the
# vendored copy is downloaded and built statically automatically.

cmake_minimum_required(VERSION 3.16)
project(bits-crush-native C)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
if(WIN32)
  set(CMAKE_C_EXTENSIONS ON)
else()
  set(CMAKE_C_EXTENSIONS OFF)
endif()

if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
  set(CMAKE_BUILD_TYPE Release CACHE STRING "Build type" FORCE)
endif()
set(CMAKE_C_FLAGS_RELEASE "-O2 -g" CACHE STRING "Release C flags" FORCE)

if(NOT WIN32)
  find_package(PkgConfig QUIET)
endif()

option(RAYLIB_LOCAL "Force vendored raylib 5.5 even if pkg-config finds one" OFF)

set(RAYLIB_VER 5.5)
set(TP_DIR "${CMAKE_CURRENT_SOURCE_DIR}/third_party")
set(RL_SRC_DIR "${TP_DIR}/raylib-${RAYLIB_VER}/src")
set(RL_A "${RL_SRC_DIR}/libraylib.a")
set(RL_TGZ "${TP_DIR}/raylib-${RAYLIB_VER}.tar.gz")
set(RL_URL "https://github.com/raysan5/raylib/archive/refs/tags/${RAYLIB_VER}.tar.gz")

set(USE_VENDORED_RAYLIB OFF)
if(NOT RAYLIB_LOCAL)
  if(WIN32)
    find_path(RAYLIB_INCLUDE_DIR raylib.h)
    find_library(RAYLIB_LIBRARY NAMES raylib)
    if(RAYLIB_INCLUDE_DIR AND RAYLIB_LIBRARY)
      set(RAYLIB_FOUND TRUE)
    endif()
  elseif(PkgConfig_FOUND)
    pkg_check_modules(RAYLIB IMPORTED_TARGET raylib)
  endif()
endif()
if(RAYLIB_LOCAL OR NOT RAYLIB_FOUND)
  set(USE_VENDORED_RAYLIB ON)
endif()

if(USE_VENDORED_RAYLIB)
  if(NOT EXISTS "${RL_SRC_DIR}/raylib.h")
    if(NOT EXISTS "${RL_TGZ}")
      message(STATUS "Downloading raylib ${RAYLIB_VER}")
      file(MAKE_DIRECTORY "${TP_DIR}")
      file(DOWNLOAD "${RL_URL}" "${RL_TGZ}" TLS_VERIFY ON SHOW_PROGRESS STATUS _dl)
      list(GET _dl 0 _dl_code)
      if(NOT _dl_code EQUAL 0)
        list(GET _dl 1 _dl_msg)
        file(REMOVE "${RL_TGZ}")
        message(FATAL_ERROR "Failed to download raylib ${RAYLIB_VER}: ${_dl_msg}")
      endif()
    endif()
    message(STATUS "Extracting ${RL_TGZ}")
    execute_process(
      COMMAND ${CMAKE_COMMAND} -E tar xzf "${RL_TGZ}"
      WORKING_DIRECTORY "${TP_DIR}"
      RESULT_VARIABLE _tar_r)
    if(NOT _tar_r EQUAL 0 OR NOT EXISTS "${RL_SRC_DIR}/raylib.h")
      message(FATAL_ERROR "Failed to extract raylib ${RAYLIB_VER}")
    endif()
  endif()

  find_program(BITSCRUSH_MAKE NAMES gmake make REQUIRED)
  add_custom_command(
    OUTPUT "${RL_A}"
    COMMAND ${BITSCRUSH_MAKE} PLATFORM=PLATFORM_DESKTOP RAYLIB_LIBTYPE=STATIC
    WORKING_DIRECTORY "${RL_SRC_DIR}"
    COMMENT "Building static raylib ${RAYLIB_VER}"
    VERBATIM)
  add_custom_target(raylib_vendor DEPENDS "${RL_A}")

  add_library(raylib_local STATIC IMPORTED)
  set_target_properties(raylib_local PROPERTIES
    IMPORTED_LOCATION "${RL_A}"
    INTERFACE_INCLUDE_DIRECTORIES "${RL_SRC_DIR}")
  add_dependencies(raylib_local raylib_vendor)
endif()

set(CORE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../../core")
set(APP_SOURCES
  src/main.c
  src/cw_audio.c
  "${CORE_DIR}/bits_crush.c")

add_executable(bitscrush ${APP_SOURCES})

if(NOT DEFINED GIT_REV OR NOT GIT_REV)
  execute_process(
    COMMAND git -C "${CMAKE_CURRENT_SOURCE_DIR}" rev-parse --short HEAD
    OUTPUT_VARIABLE GIT_REV
    OUTPUT_STRIP_TRAILING_WHITESPACE
    ERROR_QUIET)
  if(NOT GIT_REV)
    set(GIT_REV unknown)
  endif()
endif()

target_compile_definitions(bitscrush PRIVATE _GNU_SOURCE GIT_REV="${GIT_REV}")
target_compile_options(bitscrush PRIVATE
  -Wall -Wextra -Wno-unused-parameter -Wno-missing-field-initializers)
if(CMAKE_C_COMPILER_ID STREQUAL "GNU")
  target_compile_options(bitscrush PRIVATE -Wno-format-truncation)
endif()
target_include_directories(bitscrush PRIVATE src "${CORE_DIR}")

if(USE_VENDORED_RAYLIB)
  target_link_libraries(bitscrush PRIVATE raylib_local)
  if(APPLE)
    target_link_libraries(bitscrush PRIVATE
      "-framework CoreVideo" "-framework IOKit" "-framework Cocoa" "-framework OpenGL" "-framework AudioToolbox" "-framework CoreAudio")
  elseif(WIN32)
    target_link_libraries(bitscrush PRIVATE opengl32 gdi32 winmm)
  else()
    target_link_libraries(bitscrush PRIVATE GL X11 dl rt m pthread)
  endif()
elseif(WIN32)
  target_include_directories(bitscrush PRIVATE "${RAYLIB_INCLUDE_DIR}")
  target_link_libraries(bitscrush PRIVATE "${RAYLIB_LIBRARY}" opengl32 gdi32 winmm)
else()
  target_link_libraries(bitscrush PRIVATE PkgConfig::RAYLIB m pthread)
endif()

if(NOT CMAKE_CURRENT_BINARY_DIR STREQUAL CMAKE_CURRENT_SOURCE_DIR)
  add_custom_command(TARGET bitscrush POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy $<TARGET_FILE:bitscrush> "${CMAKE_CURRENT_SOURCE_DIR}/$<TARGET_FILE_NAME:bitscrush>"
    COMMENT "Copy bitscrush to native/bits_crush/ root")
endif()

include(GNUInstallDirs)

install(TARGETS bitscrush RUNTIME DESTINATION ${CMAKE_INSTALL_BINDIR})
install(FILES desktop/bitscrush.desktop
  DESTINATION ${CMAKE_INSTALL_DATAROOTDIR}/applications)

install(CODE "
  set(_desk_dir \"\$ENV{DESTDIR}\${CMAKE_INSTALL_PREFIX}/${CMAKE_INSTALL_DATAROOTDIR}/applications\")
  set(_bindir \"\${CMAKE_INSTALL_PREFIX}/${CMAKE_INSTALL_BINDIR}\")
  file(READ \"\${_desk_dir}/bitscrush.desktop\" _c)
  string(REGEX REPLACE \"Exec=[^\\n]*\" \"Exec=\${_bindir}/bitscrush\" _c \"\${_c}\")
  file(WRITE \"\${_desk_dir}/bitscrush.desktop\" \"\${_c}\")
  find_program(_uddb update-desktop-database)
  if(_uddb)
    execute_process(COMMAND \"\${_uddb}\" -q \"\${_desk_dir}\" ERROR_QUIET)
  endif()
")

set(_uninst_in "${CMAKE_CURRENT_BINARY_DIR}/cmake_uninstall.cmake.in")
file(WRITE "${_uninst_in}" [=[
if(NOT EXISTS "@CMAKE_CURRENT_BINARY_DIR@/install_manifest.txt")
  message(FATAL_ERROR "Cannot find install manifest: @CMAKE_CURRENT_BINARY_DIR@/install_manifest.txt")
endif()
file(READ "@CMAKE_CURRENT_BINARY_DIR@/install_manifest.txt" files)
string(REGEX REPLACE "\n" ";" files "${files}")
foreach(file ${files})
  set(p "$ENV{DESTDIR}${file}")
  if(EXISTS "${p}" OR IS_SYMLINK "${p}")
    file(REMOVE "${p}")
  endif()
endforeach()
]=])
configure_file("${_uninst_in}" "${CMAKE_CURRENT_BINARY_DIR}/cmake_uninstall.cmake" @ONLY)
add_custom_target(uninstall
  COMMAND ${CMAKE_COMMAND} -P "${CMAKE_CURRENT_BINARY_DIR}/cmake_uninstall.cmake")
