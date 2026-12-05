#!/bin/sh
# Mac 창 프로그램 빌드. 쓰는 법: build.sh [test]
# SWIFTC · SWIFTFLAGS 환경 변수로 컴파일러와 옵션을 바꿀 수 있다(없으면 swiftc).
set -e
cd "$(dirname "$0")"
SWIFTC=${SWIFTC:-swiftc}
mkdir -p bin
if [ "$1" = "test" ]; then
  # main.swift는 최상위 코드를 쓰는 파일이 하나여야 해서 시험에서는 Tests/main.swift로 바꾼다
  SRC=$(ls Sources/*.swift | grep -v '/main\.swift$')
  # shellcheck disable=SC2086
  $SWIFTC $SWIFTFLAGS $SRC Tests/main.swift -o bin/MacDriverTests
  bin/MacDriverTests "$(cd ../.. && pwd)/packages/protocol/fixtures/win"
else
  # shellcheck disable=SC2086
  $SWIFTC $SWIFTFLAGS -O Sources/*.swift -o bin/MacDriver
fi
