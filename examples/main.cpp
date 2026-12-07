#include <iostream>
#include <iterator>
#include <set>

int main() {
    int count, value;
    std::cin >> count;
    std::set<int> values;
    while (count-- > 0 && std::cin >> value) {
        values.insert(value);
    }
    if (values.size() < 2) std::cout << "NONE\n";
    else std::cout << *std::next(values.rbegin()) << '\n';
}
