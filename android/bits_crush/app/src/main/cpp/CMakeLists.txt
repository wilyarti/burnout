cmake_minimum_required(VERSION 3.22.1)
project(bits_crush C)

set(CMAKE_C_STANDARD 99)
set(CMAKE_C_STANDARD_REQUIRED ON)

# Shared pure freestanding C99 core (zero malloc, single g_machine mega-struct)
set(CORE_DIR "${CMAKE_CURRENT_LIST_DIR}/../../../../../../core")

add_library(bits_crush SHARED
    "${CORE_DIR}/bits_crush.c"
    gles3_renderer.c
    jni_bridge.c
)

target_include_directories(bits_crush PRIVATE "${CORE_DIR}")

# Android 15+ 16 KB page-size ELF LOAD segment alignment
target_link_options(bits_crush PRIVATE "-Wl,-z,max-page-size=16384")

target_link_libraries(bits_crush
    GLESv3
    EGL
    log
    m
)
