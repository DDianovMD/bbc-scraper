import { chromium, Browser, Page, FrameLocator, Locator } from 'playwright';
import { mkdir, writeFile, appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Article } from './types/Article.js';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = join(__filename, '..');
const outputDir: string = join(__dirname, 'results');

await ensureDir(outputDir);

const browser: Browser = await chromium.launch({ headless: false });
const baseURL: string = 'https://www.bbc.com';

const page: Page = await openBrowserAndAcceptCookies();
let hasNextPage: boolean = true;

while (hasNextPage) {
    const articleContainers: Locator[] = await getArticleContainers(page);
    for (const anchorElement of articleContainers) {
        const article: Article | undefined = await extractArticleData(anchorElement);

        if (article) {
            await saveArticleToFile(article, outputDir);
        }
    }

    const nextPageButton: Locator = page.getByRole('button', { name: 'Next page' });
    if (await nextPageButton.isVisible() && await nextPageButton.isEnabled()) {
        await nextPageButton.click();
        await page.waitForLoadState();
        console.log('Navigated to next page');
        await delay(3000); // Add a delay to avoid overwhelming the server
    } else {
        hasNextPage = false;
    }
}


async function openBrowserAndAcceptCookies(): Promise<Page> {
    const page: Page = await browser.newPage();

    await page.goto(`${baseURL}/news/world/europe`);
    await page.waitForLoadState('networkidle');

    const cookieFrame: FrameLocator = page.frameLocator('iframe[title*="Consent Message"]');
    const agreeButton = cookieFrame.getByRole('button', { name: 'I agree' });
    await agreeButton?.click();
    return page;
}

async function getArticleContainers(page: Page): Promise<Locator[]> {
    const latestUpdates: Locator = page.locator('section[data-analytics_group_name="Latest updates"]');
    const articlesOuterContainer: Locator = latestUpdates.locator('div[data-testid]');
    const anchorElements: Locator[] = await (articlesOuterContainer.locator('a')).all();
    return anchorElements;
}

async function getArticleParagraphs(contentLayouts: Locator[]): Promise<string[]> {
    const articleContent: string[] = [];
    
    for (const contentLayout of contentLayouts) {
        const paragraphs: Locator[] = await contentLayout.locator('p').all();        
    
        for (const paragraph of paragraphs) {
            const paragraphText: string = await paragraph.innerText();
            articleContent.push(paragraphText);
        }
    }
    
    return articleContent;
}

async function extractArticleData(anchorElement: Locator): Promise<Article | undefined> {
    const newPage: Page = await browser.newPage();
    const href: string | null = await anchorElement.getAttribute('href');
    
    if (href) {
        await newPage.goto(`${baseURL}${href}`);
        
        const newsTitle: string = await newPage.locator('h1').innerText();
        const datePublished: string = await newPage.locator('time').innerText();
        const contentLayouts: Locator[] = await newPage.locator('div[class*="LayoutBlockStyled"]').all();
        const paragraphs: string[] = await getArticleParagraphs(contentLayouts);

        const article: Article = {
            title: newsTitle,
            datePublished: datePublished,
            content: paragraphs
        }
        
        await newPage.close();
        return article;
    }
}

async function ensureDir(dirPath: string) {
  try {
    await mkdir(dirPath, { recursive: true });
    console.log('Directory is ready!');
  } catch (err) {
    console.error('Failed to create directory', err);
  }
}

async function saveArticleToFile(article: Article, outputDir: string) { 
    try {
        const currentDate: string = new Date().toISOString().replace(/:/g, '-');;
        // Generate unique file name based on article title and current date
        const fileName: string = `${article.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_${currentDate}.txt`;

        const filePath: string = join(outputDir, fileName);
        // Save article content to file, joining paragraphs with newlines
        await writeFile(filePath, JSON.stringify(article, null, 2), 'utf-8');
        
        console.log(`Successfully saved: ${fileName}`);
    } catch (error) {
        console.error('Error saving article:', error);
    }
}

function delay(ms: number) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

console.log('Script exited with code 0');
await browser.close();