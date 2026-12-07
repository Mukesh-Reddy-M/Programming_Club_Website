class Invalid(ValueError):
    def __init__(self, message, field='', status=400):
        super().__init__(message)
        self.field, self.status = field, status

def check_update(db, table, ident):
    if table not in ('challenges','club_content'): raise ValueError('Unknown record type.')
    exists=db.execute('SELECT 1 FROM '+table+' WHERE id=?',(ident,)).fetchone()
    if not exists: raise Invalid('Record not found.',status=404)
    raise Invalid('This record changed. Reload before saving.',status=409)
