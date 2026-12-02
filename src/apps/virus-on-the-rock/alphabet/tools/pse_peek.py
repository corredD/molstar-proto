import pickle, sys, io
class Dummy:
    def __setstate__(self, st): self.state = st
class Safe(pickle.Unpickler):
    def find_class(self, module, name):
        if (module, name) == ('pymol', 'Session_Storage'): return Dummy
        if (module, name) in (('copy_reg', '_reconstructor'), ('copyreg', '_reconstructor')): return lambda cls, base, state: Dummy()
        if (module, name) in (('__builtin__', 'object'), ('builtins', 'object')): return object
        raise pickle.UnpicklingError(f"global refused: {module}.{name}")
def load(path):
    with open(path, 'rb') as f: return Safe(f).load()
s = load(sys.argv[1])
print(type(s), list(s.keys()) if isinstance(s, dict) else len(s))
print('view', s.get('view'))
for n in s.get('names', []):
    if n: print('name', n[0], 'type', n[1], 'objtype', n[4], len(str(n))//1000, 'k')
