#include <iostream>

int main() {
    int n;
    std::cin >> n;

    // Este bucle debería imprimir los números del 1 al n (inclusive),
    // uno por línea, pero tiene un error de límite. Corrígelo.
    for (int i = 1; i < n; i++) {
        std::cout << i << "\n";
    }

    return 0;
}
