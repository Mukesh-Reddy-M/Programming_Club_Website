import sys

def second_largest(values):
    distinct = sorted(set(values))
    if len(distinct) < 2:
        return "NONE"
    return distinct[-2]

count, *numbers = map(int, sys.stdin.read().split())
print(second_largest(numbers[:count]))
