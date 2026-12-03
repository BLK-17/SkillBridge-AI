"""Deterministic lexical features for the local retrieval demonstration."""
import hashlib
import math
import re

STOP_WORDS = {"a", "an", "and", "the", "is", "of", "to", "in", "for", "with", "how", "what", "me", "about"}


def vectorize(text, dimension=64):
    vector = [0.0] * dimension
    for word in re.findall(r"[a-z0-9]+", text.lower()):
        if word in STOP_WORDS:
            continue
        bucket = int.from_bytes(hashlib.blake2b(word.encode(), digest_size=8).digest(), "big") % dimension
        vector[bucket] += 1
    norm = math.sqrt(sum(value * value for value in vector))
    return [value / norm for value in vector] if norm else vector
