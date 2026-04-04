#include <iostream>
#include <vector>
#include <chrono>
#include <algorithm>
#include <numeric>
#include <string>
#include <cstdint>

// SIZE = 8192 results in a 256MB matrix (8192 * 8192 * 4 bytes).
// This size is chosen to vastly exceed the L3 cache of modern mobile SoCs
// (which typically range from 4MB to 16MB), ensuring we measure DRAM latency.
const int SIZE = 8192;
const int ITERATIONS = 50;

// Use volatile to prevent the compiler from optimizing away the entire loop
// or replacing the summation with a closed-form mathematical formula.
volatile std::int64_t gSum;

void row_major_traversal(const std::vector<int>& matrix) {
    std::int64_t sum = 0;
    for (int i = 0; i < SIZE; ++i) {
        // Disable auto-vectorization to ensure we are measuring the effects
        // of memory latency and cache misses, not the benefit of SIMD.
        #pragma clang loop vectorize(disable)
        for (int j = 0; j < SIZE; ++j) {
            sum += matrix[i * SIZE + j];
        }
    }
    gSum = sum;
}

void col_major_traversal(const std::vector<int>& matrix) {
    std::int64_t sum = 0;
    for (int j = 0; j < SIZE; ++j) {
        // Disable auto-vectorization to maintain a fair comparison with the
        // row-major traversal.
        #pragma clang loop vectorize(disable)
        for (int i = 0; i < SIZE; ++i) {
            sum += matrix[i * SIZE + j];
        }
    }
    gSum = sum;
}

void print_usage(const char* prog_name) {
    std::cerr << "Usage: " << prog_name << " [row|col|both]" << std::endl;
}

int main(int argc, char** argv) {
    std::string mode = "both";
    if (argc > 1) {
        mode = argv[1];
        if (mode != "row" && mode != "col" && mode != "both") {
            print_usage(argv[0]);
            return 1;
        }
    }

    std::vector<int> matrix;
    std::cout << "Allocating " << (SIZE * SIZE * sizeof(int)) / (1024 * 1024)
              << "MB matrix..." << std::endl;
    matrix.resize(SIZE * SIZE);

    std::iota(matrix.begin(), matrix.end(), 0);

    if (mode == "row" || mode == "both") {
        std::cout << "Starting Row-major Traversal..." << std::endl;
        auto start = std::chrono::high_resolution_clock::now();
        for (int i = 0; i < ITERATIONS; ++i) {
            row_major_traversal(matrix);
        }
        auto end = std::chrono::high_resolution_clock::now();
        std::cout << "Row-major Total Time: "
                  << std::chrono::duration_cast<std::chrono::milliseconds>(end - start).count()
                  << " ms" << std::endl;
    }

    if (mode == "col" || mode == "both") {
        std::cout << "Starting Column-major Traversal..." << std::endl;
        auto start = std::chrono::high_resolution_clock::now();
        for (int i = 0; i < ITERATIONS; ++i) {
            col_major_traversal(matrix);
        }
        auto end = std::chrono::high_resolution_clock::now();
        std::cout << "Column-major Total Time: "
                  << std::chrono::duration_cast<std::chrono::milliseconds>(end - start).count()
                  << " ms" << std::endl;
    }

    return 0;
}
