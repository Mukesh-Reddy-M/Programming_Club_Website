// Optional browser test. Start a dedicated test server before running this script.
const {chromium}=require('playwright');
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try {
    for(const width of [375,1366]){
      const page=await browser.newPage({viewport:{width,height:850}});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
      await page.goto(process.env.CLUB_TEST_URL+'/admin');
      await page.getByLabel('Username').fill(process.env.ADMIN_USER);
      await page.getByLabel('Password').fill(process.env.CLUB_TEST_PASSWORD);
      await page.getByRole('button',{name:'Sign in'}).click();
      await page.getByText('Recent activity',{exact:true}).waitFor();
      for(const section of ['Weekly challenges','Events','Announcements','Team','Records & schedule','Submissions','Registrations','Activity']){
        await page.locator('.admin-sections').getByRole('button',{name:section,exact:true}).click();
        await page.waitForLoadState('networkidle');
        if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error(section+' overflows at '+width);
      }
      for(const path of ['/events','/team','/problems','/']){
        await page.goto(process.env.CLUB_TEST_URL+path);await page.waitForLoadState('networkidle');
      }
      if(errors.length)throw Error(errors.join('\n'));
      console.log(width+'px passed');await page.close();
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
