"""
Quanto contano le patch vecchie: le usa chi impara le abitudini (oggetti, partenze, rune).

Cosa si compra cambia da una patch all'altra; contare tutte le partite allo stesso modo
consiglierebbe oggetti che nessuno compra piu'. Ogni quota si segue quindi patch per
patch: quella di prima e' il punto di partenza, e le partite nuove la correggono. Il
ricordo non supera KEEP scelte, diviso per le patch passate: dopo un salto lungo conta
meno. Dove le partite nuove sono poche restano le abitudini vecchie.

KEEP e' stato scelto prevedendo gli acquisti di meta' partite di ogni patch con l'altra
meta' e le patch prima: tra 200 e 400 il risultato e' quasi lo stesso.
"""
import numpy as np
KEEP = 300

def index(patch):
    """16.24 e' 1624. In un anno le patch sono 24: tra 15.24 e 16.1 ne passa una."""
    return patch // 100 * 24 + patch % 100

def track(cell, item, patch, every, cells, items, keep=KEEP):
    """
    cell, item, patch: una scelta per riga; every: tutte le patch, in ordine, anche quelle
    senza righe. Restituisce [patch, cella, scelta]: le quote come si conoscono a quella patch.
    """
    at = np.searchsorted(every, patch); A = np.zeros((cells, items)); out = np.zeros((len(every), cells, items), np.float32)
    for k, p in enumerate(every):
        if k:
            most = keep / (index(p) - index(every[k - 1])); A *= most / (A.sum(1, keepdims=True) + most)
        q = at == k; A += np.bincount(cell[q] * items + item[q], minlength=cells * items).reshape(cells, items)
        out[k] = A / np.maximum(A.sum(1, keepdims=True), 1e-9)
    return out

def weights(total, every, keep=KEEP):
    """total [patch, gruppo]: quante scelte. Quanto pesa oggi una scelta di ogni patch: le quote pesate sono le stesse di track."""
    w, m = np.ones(total.shape), np.zeros(total.shape[1])
    for k, p in enumerate(every):
        if k: most = keep / (index(p) - index(every[k - 1])); f = most / (m + most); w[:k] *= f; m = m * f
        m = m + total[k]
    return w
