#include <stdio.h>
#include "utils.h"

struct Node {
    int value;
    struct Node* next;
};

int sum_values(int a, int b) {
    if (a < 0) {
        return b;
    }
    return a + b;
}
