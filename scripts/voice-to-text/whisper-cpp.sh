#!/bin/sh
# Reference local voice-to-text provider: stdin audio -> stdout transcript.
# Requires ffmpeg and whisper-cli (whisper.cpp) on PATH, plus a model file
# pointed to by WHISPER_MODEL (e.g. ggml-small.bin from
# https://huggingface.co/ggerganov/whisper.cpp). whisper-cli only accepts
# 16 kHz mono WAV files, so the audio is converted through a temp file.
set -eu

model=${WHISPER_MODEL:?Set WHISPER_MODEL to a ggml model file (e.g. /path/to/ggml-small.bin)}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM

ffmpeg -v error -i pipe:0 -ar 16000 -ac 1 -t 300 -f wav "$tmp/in.wav"
whisper-cli -m "$model" -f "$tmp/in.wav" -otxt -of "$tmp/out" -nt >/dev/null
cat "$tmp/out.txt"
