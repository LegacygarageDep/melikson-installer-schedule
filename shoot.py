import sys
from playwright.sync_api import sync_playwright
url=sys.argv[1]; out=sys.argv[2]
with sync_playwright() as p:
    b=p.chromium.launch()
    for name,vw,vh,role in [("desktop-owner-1440x950",1440,950,"owner"),("phone-owner-390x844",390,844,"owner"),("phone-installer-italo-390x844",390,844,"installer")]:
        pg=b.new_page(viewport={"width":vw,"height":vh})
        errs=[]
        pg.on("pageerror",lambda e:errs.append(str(e)))
        pg.add_init_script("localStorage.setItem('role','%s')"%role)
        pg.goto(url, timeout=120000); pg.wait_for_selector(".metrics", timeout=60000)
        pg.wait_for_timeout(500)
        pg.screenshot(path="%s/%s.png"%(out,name))
        print(name,"errors:",errs,"scrollWidth:",pg.evaluate("document.documentElement.scrollWidth"))
    b.close()
