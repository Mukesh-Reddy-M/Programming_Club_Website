#include <stdio.h>
#include <limits.h>

int main(void) {
    int count, value;
    int first = INT_MIN, second = INT_MIN;
    if (scanf("%d", &count) != 1) return 1;
    for (int i = 0; i < count; i++) {
        if (scanf("%d", &value) != 1) return 1;
        if (value > first) {
            second = first;
            first = value;
        } else if (value < first && value > second) {
            second = value;
        }
    }
    if (second == INT_MIN) puts("NONE");
    else printf("%d\n", second);
    return 0;
}
