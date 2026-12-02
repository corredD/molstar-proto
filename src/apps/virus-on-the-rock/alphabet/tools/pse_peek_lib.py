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
