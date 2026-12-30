# Checks the drawing on a computer, and saves both screens in out/. Needs only a C++ compiler.
SOURCES = preview.cpp ../src/canvas.cpp ../src/fonts.cpp ../src/screens.cpp ../src/session.cpp

out/practicing.ppm: $(SOURCES) $(wildcard ../src/*.h)
	mkdir -p out
	$(CXX) -std=c++17 -O1 -g -Wall -Wextra -fsanitize=address,undefined -fno-sanitize-recover -o out/preview $(SOURCES)
	out/preview out
