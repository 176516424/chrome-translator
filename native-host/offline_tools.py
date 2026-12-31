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
