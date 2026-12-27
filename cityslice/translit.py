"""Greek -> Latin transliteration (simplified ELOT 743 / UN style) for names lacking name:en."""
import unicodedata

_DI = {"αι": "ai", "ει": "ei", "οι": "oi", "ου": "ou", "υι": "yi",
       "μπ": "b", "ντ": "d", "γκ": "g", "γγ": "ng", "γχ": "nch", "γξ": "nx",
       "αυ": "av", "ευ": "ev", "ηυ": "iv"}
_S = {"α": "a", "β": "v", "γ": "g", "δ": "d", "ε": "e", "ζ": "z", "η": "i", "θ": "th", "ι": "i",
      "κ": "k", "λ": "l", "μ": "m", "ν": "n", "ξ": "x", "ο": "o", "π": "p", "ρ": "r", "σ": "s",
      "ς": "s", "τ": "t", "υ": "y", "φ": "f", "χ": "ch", "ψ": "ps", "ω": "o"}


def _strip(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def translit(s):
    if not s:
        return s
    t = _strip(s)
    out, i = [], 0
    low = t.lower()
    while i < len(t):
        pair = low[i:i + 2]
        if pair in _DI:
            r = _DI[pair]
            # αυ/ευ before unvoiced consonants -> af/ef
            if pair in ("αυ", "ευ", "ηυ") and i + 2 < len(low) and low[i + 2] in "θκξπστφχψ":
                r = r[0] + "f"
            if pair in ("μπ", "ντ") and (i == 0 or low[i - 1] == " ") is False:
                r = {"μπ": "mp", "ντ": "nt"}[pair]
            n = 2
        elif low[i] in _S:
            r, n = _S[low[i]], 1
        else:
            r, n = t[i], 1
        if t[i].isupper() and r:
            r = r[0].upper() + r[1:]
        out.append(r)
        i += n
    return "".join(out)


def is_greek(s):
    return any("Ͱ" <= c <= "Ͽ" or "ἀ" <= c <= "῿" for c in s)


def en_name(tags):
    if tags.get("name:en"):
        return tags["name:en"]
    if tags.get("int_name"):
        return tags["int_name"]
    n = tags.get("name")
    if not n:
        return None
    return translit(n) if is_greek(n) else n
