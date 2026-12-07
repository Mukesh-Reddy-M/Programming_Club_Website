import unittest
import server

class JudgeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server.detect_judge()

    def test_verdicts(self):
        for lang in server.LANGUAGES:
            if not server.VERSIONS[lang]:continue
            if lang=='Python':
                wrap='%s'
                cases=['print(1)','print(0)','raise Exception()', 'while True: pass','print("x"*100000)']
            elif lang=='Java':
                wrap='class Main{public static void main(String[] args){%s}}'
                cases=['System.out.print(1);','System.out.print(0);','System.exit(1);','while(true){}','for(int i=0;i<100000;i++)System.out.print(1);']
            else:
                wrap='#include <stdio.h>\nint main(){%s}'
                cases=['puts("1");','puts("0");','return 1;','for(;;){}','for(int i=0;i<100000;i++)puts("x");']
            expected=['Accepted','Wrong answer','Runtime error','Time limit exceeded','Runtime error']
            if lang!='Python':cases.append('invalid syntax');expected.append('Compilation error')
            for code,verdict in zip(cases,expected):
                with self.subTest(language=lang,verdict=verdict):
                    result=server.evaluate(lang,wrap%code,'','submit',[['','1']])
                    self.assertEqual(result['status'],verdict,result)

    def test_isolation(self):
        if not server.SANDBOX:self.skipTest('Linux bubblewrap unavailable')
        for code in ['open("/etc/passwd").read()','import socket; socket.create_connection(("127.0.0.1",1),1)']:
            self.assertEqual(server.evaluate('Python',code,'','run',[])['status'],'Runtime error')
