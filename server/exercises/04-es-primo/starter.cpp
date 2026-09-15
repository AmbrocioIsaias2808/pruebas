#include <iostream>

bool esPrimo(int n) {
    // TODO: implementa la lógica. Devuelve false si n < 2.
    // Un número es primo si no tiene divisores entre 2 y sqrt(n).

    return false;
}

int main() {
    int n;
    std::cin >> n;
    std::cout << (esPrimo(n) ? "true" : "false") << "\n";
    return 0;
}
