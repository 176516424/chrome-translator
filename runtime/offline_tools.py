"""Offline English dictionary suggestions."""
from functools import lru_cache
from pathlib import Path
import re


@lru_cache(maxsize=1)
def spelling():
    import symspellpy
    engine = symspellpy.SymSpell(max_dictionary_edit_distance=2)
    path = Path(symspellpy.__file__).with_name('frequency_dictionary_en_82_765.txt')
    if not engine.load_dictionary(str(path), 0, 1):
        raise RuntimeError('Missing frequency dictionary')
    return engine


def words(data):
    key = data.get('word')
    if not isinstance(key, str) or not re.fullmatch('[a-z]{2,32}', key):
        return {'error': '请输入 2–32 个英文字母。'}
    import simplemma
    lemma = simplemma.lemmatize(key, lang='en')
    if data.get('lemmaOnly') is True:
        return {'lemma': lemma}
    from symspellpy import Verbosity
    from rapidfuzz import process, fuzz
    engine = spelling()
    hits = engine.lookup(key, Verbosity.CLOSEST, max_edit_distance=1 if len(key)<5 else 2)
    options = [hit.term for hit in hits[:6] if hit.term != key]
    split = ''
    if len(key) >= 7 and key not in engine.words:
        split = engine.word_segmentation(key, max_edit_distance=0).segmented_string
        if ' ' not in split or any(w not in engine.words for w in split.split()):
            split = ''
    if len(key) >= 4:
        near = process.extract(key, list(engine.words), scorer=fuzz.ratio, limit=6, score_cutoff=75)
        options.extend(w for w, _, _ in near if w != key)
    return {'lemma': lemma, 'suggestions': list(dict.fromkeys(options))[:8], 'split': split}


def proofread(data):
    text = data.get('text')
    if not isinstance(text, str) or not 0 < len(text) <= 4000:
        return {'error': '请输入不超过 4000 字符的英文文本。'}
    from symspellpy import Verbosity
    engine = spelling()
    corrections = []
    for match in re.finditer(r'[A-Za-z]+', text):
        word = match.group(0)
        if len(word) < 3 or len(word) > 32 or word.isupper():
            continue
        start, end = match.start(), match.end()
        if word[0].isupper() and start > 0 and not re.search(r'[.!?]\s*$', text[:start]):
            continue
        lower = word.lower()
        if lower in engine.words:
            continue
        hits = engine.lookup(lower, Verbosity.TOP, max_edit_distance=1 if len(lower) < 5 else 2)
        if hits and hits[0].term != lower:
            term = hits[0].term
            fixed = term.capitalize() if word[0].isupper() else term
            corrections.append({'startIndex': start, 'endIndex': end, 'correction': fixed})
            if len(corrections) >= 30:
                break
    return {'ok': True, 'corrections': corrections}
