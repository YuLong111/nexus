"""Print all prime numbers below 100."""

from math import isqrt


def is_prime(n):
    return n >= 2 and all(n % d != 0 for d in range(2, isqrt(n) + 1))


if __name__ == "__main__":
    print(*(n for n in range(2, 100) if is_prime(n)))
