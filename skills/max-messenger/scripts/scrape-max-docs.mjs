#!/usr/bin/env node

import * as cheerio from 'cheerio';
import { execFile as execFileCb } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import slugify from 'slugify';
import TurndownService from 'turndown';

const execFile = promisify(execFileCb);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SITE_ORIGIN = 'https://dev.max.ru';
const DOC_ROOTS = [`${SITE_ORIGIN}/docs`, `${SITE_ORIGIN}/docs-api`];
const USER_AGENT = 'max-messenger-skill-scraper/1.0';

const REPOS = [
  {
    key: 'js',
    owner: 'max-messenger',
    repo: 'max-bot-api-client-ts',
    title: 'MAX JavaScript/TypeScript Client Reference',
    output: 'max-js-client.md',
    include: (file) => {
      if (file.path === 'readme.md' || file.path === 'package.json') return true;
      if (file.path.startsWith('docs/') && file.path.endsWith('.md')) return true;
      if (file.path.startsWith('examples/') && file.path.endsWith('.ts')) return true;
      if (file.path.startsWith('src/') && file.path.endsWith('.ts')) return true;
      return false;
    },
  },
  {
    key: 'go',
    owner: 'max-messenger',
    repo: 'max-bot-api-client-go',
    title: 'MAX Go Client Reference',
    output: 'max-go-client.md',
    include: (file) => {
      if (file.path === 'README.md' || file.path === 'DEVELOPMENT.md') return true;
      if (file.path === 'go.mod' || file.path === 'schema.yaml') return true;
      if (file.path.endsWith('_test.go')) return false;
      if (file.path.startsWith('stabs/')) return false;
      if (file.path.startsWith('example/simple/upload/')) return false;
      if (file.path.startsWith('http/') && file.path.endsWith('.http')) return true;
      if (file.path.startsWith('example/') && file.path.endsWith('.go')) return true;
      if (file.path.startsWith('model/') && file.path.endsWith('.go')) return true;
      if (!file.path.includes('/') && file.path.endsWith('.go')) return true;
      return false;
    },
  },
];

function parseArgs(argv) {
  const args = {
    out: path.resolve(__dirname, '..', 'references'),
    renderer: 'http',
    delayMs: 100,
    maxPages: Number.POSITIVE_INFINITY,
    skipSite: false,
    skipGithub: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];

    if (arg === '--out') {
      args.out = path.resolve(next);
      i += 1;
    } else if (arg === '--renderer') {
      args.renderer = next;
      i += 1;
    } else if (arg === '--delay-ms') {
      args.delayMs = Number(next);
      i += 1;
    } else if (arg === '--max-pages') {
      args.maxPages = Number(next);
      i += 1;
    } else if (arg === '--skip-site') {
      args.skipSite = true;
    } else if (arg === '--skip-github') {
      args.skipGithub = true;
    } else if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!['http', 'pinchtab'].includes(args.renderer)) {
    throw new Error('--renderer must be "http" or "pinchtab"');
  }

  return args;
}

function printHelp() {
  console.log(`Usage:
  node skills/max-messenger/scripts/scrape-max-docs.mjs [options]

Options:
  --out <dir>          Output references directory. Defaults to this skill's references/.
  --renderer <mode>    "http" for static HTML fetches, or "pinchtab" for rendered page HTML.
  --delay-ms <n>       Delay between docs page requests. Default: 100.
  --max-pages <n>      Limit site crawl pages for smoke tests.
  --skip-site          Skip dev.max.ru docs/API crawl.
  --skip-github        Skip GitHub client library references.
`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  await mkdir(args.out, { recursive: true });

  const manifest = {
    generatedAt: new Date().toISOString(),
    renderer: args.renderer,
    sources: {},
    outputs: {},
  };

  if (!args.skipSite) {
    const pages = await crawlDocsSite(args);
    const docsPages = pages.filter((page) => new URL(page.url).pathname.startsWith('/docs') && !new URL(page.url).pathname.startsWith('/docs-api'));
    const apiPages = pages.filter((page) => new URL(page.url).pathname.startsWith('/docs-api'));

    const docsMarkdown = buildSiteReference('MAX Platform Documentation', docsPages);
    const apiMarkdown = buildSiteReference('MAX Bot API Reference', apiPages);

    await writeFile(path.join(args.out, 'max-platform-docs.md'), docsMarkdown, 'utf8');
    await writeFile(path.join(args.out, 'max-api-reference.md'), apiMarkdown, 'utf8');

    manifest.sources.devMax = {
      roots: DOC_ROOTS,
      pageCount: pages.length,
      platformDocsPageCount: docsPages.length,
      apiPageCount: apiPages.length,
    };
    manifest.outputs['max-platform-docs.md'] = { pages: docsPages.length };
    manifest.outputs['max-api-reference.md'] = { pages: apiPages.length };
  }

  if (!args.skipGithub) {
    for (const repoConfig of REPOS) {
      const repoReference = await buildRepoReference(repoConfig);
      await writeFile(path.join(args.out, repoConfig.output), repoReference.markdown, 'utf8');
      manifest.sources[repoConfig.key] = repoReference.source;
      manifest.outputs[repoConfig.output] = { files: repoReference.files.length };
    }
  }

  await writeFile(path.join(args.out, 'scrape-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  console.log('Generated references:');
  for (const [file, details] of Object.entries(manifest.outputs)) {
    console.log(`- ${file}: ${Object.entries(details).map(([key, value]) => `${key}=${value}`).join(', ')}`);
  }
}

async function crawlDocsSite(args) {
  const queued = new Set(DOC_ROOTS.map((url) => canonicalDocUrl(url)));
  const queue = [...queued];
  const pages = [];

  while (queue.length > 0 && pages.length < args.maxPages) {
    const url = queue.shift();
    if (!url) continue;

    console.log(`[docs] ${url}`);
    const html = await getPageHtml(url, args.renderer);
    const page = extractPage(url, html);
    pages.push(page);

    for (const link of extractDocLinks(html, url)) {
      if (!queued.has(link)) {
        queued.add(link);
        queue.push(link);
      }
    }

    if (args.delayMs > 0) {
      await sleep(args.delayMs);
    }
  }

  return pages;
}

async function getPageHtml(url, renderer) {
  if (renderer === 'pinchtab') {
    return renderWithPinchTab(url);
  }

  return fetchText(url, {
    accept: 'text/html,application/xhtml+xml',
  });
}

async function renderWithPinchTab(url) {
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const { stdout: tabStdout } = await execFile(npx, ['pinchtab', 'nav', url, '--new-tab', '--print-tab-id'], {
    cwd: path.resolve(__dirname, '..', '..', '..'),
    maxBuffer: 1024 * 1024,
  });
  const tabId = tabStdout.trim().split(/\s+/).at(-1);

  if (!tabId) {
    throw new Error(`PinchTab did not return a tab id for ${url}`);
  }

  const { stdout } = await execFile(npx, ['pinchtab', 'html', 'main', '--tab', tabId, '--max-chars', '2000000'], {
    cwd: path.resolve(__dirname, '..', '..', '..'),
    maxBuffer: 4 * 1024 * 1024,
  });

  return `<html><body><main>${stdout}</main></body></html>`;
}

function extractDocLinks(html, baseUrl) {
  const $ = cheerio.load(html);
  const links = [];

  $('a[href]').each((_, element) => {
    const href = $(element).attr('href');
    const canonical = canonicalDocUrl(href, baseUrl);
    if (canonical) links.push(canonical);
  });

  return [...new Set(links)];
}

function canonicalDocUrl(href, baseUrl = SITE_ORIGIN) {
  if (!href) return null;

  let parsed;
  try {
    parsed = new URL(href, baseUrl);
  } catch {
    return null;
  }

  if (parsed.origin !== SITE_ORIGIN) return null;
  parsed.hash = '';
  parsed.search = '';

  const pathName = parsed.pathname.replace(/\/$/, '') || '/';
  if (/%7B|%7D|\{|\}/i.test(pathName)) {
    return null;
  }

  if (pathName !== '/docs' && pathName !== '/docs-api' && !pathName.startsWith('/docs/') && !pathName.startsWith('/docs-api/')) {
    return null;
  }

  parsed.pathname = pathName;
  return parsed.toString();
}

function extractPage(url, html) {
  const $ = cheerio.load(html);
  const title = cleanInlineText($('main h1').first().text()) || cleanInlineText($('title').first().text()) || url;
  const markdown = htmlToMarkdown(html, url, title);

  return {
    url,
    title,
    slug: slugify(title, { lower: true, strict: true, locale: 'ru' }) || slugify(new URL(url).pathname, { lower: true, strict: true }),
    markdown,
  };
}

function htmlToMarkdown(html, pageUrl, title) {
  const $ = cheerio.load(html);
  const main = $('main').first();
  if (!main.length) {
    return `_No <main> content found for ${pageUrl}._`;
  }

  main.find('script, style, svg, noscript').remove();
  main.find('button').remove();
  main.find('*').each((_, element) => {
    const el = $(element);
    if (cleanInlineText(el.text()) === 'Скопировать') {
      el.remove();
    }
  });

  main.find('a[href]').each((_, element) => {
    const href = $(element).attr('href');
    try {
      $(element).attr('href', new URL(href, pageUrl).toString());
    } catch {
      // Leave invalid hrefs untouched.
    }
  });

  main.find('img[src]').each((_, element) => {
    const src = $(element).attr('src');
    try {
      $(element).attr('src', new URL(src, pageUrl).toString());
    } catch {
      // Leave invalid srcs untouched.
    }
  });

  normalizeHighlightedCode($, main);

  const turndown = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
  });

  turndown.addRule('fencedCode', {
    filter: (node) => node.nodeName === 'PRE' && node.firstChild && node.firstChild.nodeName === 'CODE',
    replacement: (_content, node) => {
      const code = node.firstChild;
      const languageClass = String(code.getAttribute('class') || '')
        .split(/\s+/)
        .find((className) => className.startsWith('language-'));
      const language = languageClass ? languageClass.replace('language-', '') : '';
      return `\n\n${fenced(code.textContent, language)}\n\n`;
    },
  });

  let markdown = turndown.turndown(main.html() || '');
  markdown = markdown.replace(/^#\s+.*?\n+/, '');
  markdown = markdown.replace(/^(#{1,5})\s/gm, '#$1 ');
  markdown = markdown.replace(/^(GET|POST|PUT|PATCH|DELETE)`([^`]+)`/gm, '$1 `$2`');
  markdown = markdown.replace(/^\s*Скопировать\s*$/gim, '');
  markdown = markdown.replace(/\n{3,}/g, '\n\n').trim();

  return `## ${title}\n\nSource: ${pageUrl}\n\n${markdown}\n`;
}

function normalizeHighlightedCode($, scope) {
  scope.find('code[class*="language-"]').each((_, element) => {
    const code = $(element);
    const className = code.attr('class') || '';
    const language = className.match(/language-([a-zA-Z0-9_-]+)/)?.[1] || '';
    const text = code.text().replace(/\u00a0/g, ' ');
    const replacement = `<pre><code class="${escapeHtml(`language-${language}`)}">${escapeHtml(text)}</code></pre>`;
    code.replaceWith(replacement);
  });
}

function buildSiteReference(title, pages) {
  const index = pages
    .map((page) => `- [${escapeMarkdown(page.title)}](${page.url})`)
    .join('\n');

  return [
    `# ${title}`,
    '',
    `Generated: ${new Date().toISOString()}`,
    `Page count: ${pages.length}`,
    '',
    'This file is generated by `scripts/scrape-max-docs.mjs`. It contains the scraped local copy of the official MAX developer documentation so the skill can work without reopening the web docs.',
    '',
    '## Page Index',
    '',
    index,
    '',
    '---',
    '',
    pages.map((page) => page.markdown).join('\n---\n\n'),
    '',
  ].join('\n');
}

async function buildRepoReference(config) {
  console.log(`[github] ${config.owner}/${config.repo}`);
  const repoMeta = await fetchJson(`https://api.github.com/repos/${config.owner}/${config.repo}`);
  const defaultBranch = repoMeta.default_branch;
  const ref = await fetchJson(`https://api.github.com/repos/${config.owner}/${config.repo}/git/ref/heads/${defaultBranch}`);
  const commitSha = ref.object.sha;
  const tree = await fetchJson(`https://api.github.com/repos/${config.owner}/${config.repo}/git/trees/${commitSha}?recursive=1`);
  const files = tree.tree
    .filter((entry) => entry.type === 'blob')
    .filter((entry) => entry.size < 512 * 1024)
    .filter(config.include)
    .sort((a, b) => a.path.localeCompare(b.path));

  const renderedFiles = [];
  for (const file of files) {
    const content = await fetchText(rawGithubUrl(config.owner, config.repo, commitSha, file.path), {
      accept: 'text/plain',
    });
    renderedFiles.push(renderRepoFile(file.path, content));
  }

  const markdown = [
    `# ${config.title}`,
    '',
    `Source: https://github.com/${config.owner}/${config.repo}`,
    `Commit: ${commitSha}`,
    `Generated: ${new Date().toISOString()}`,
    `Included files: ${files.length}`,
    '',
    'This file is generated by `scripts/scrape-max-docs.mjs`. It embeds the client library documentation and public source surface for local agent use.',
    '',
    '## File Index',
    '',
    files.map((file) => `- ${file.path}`).join('\n'),
    '',
    '---',
    '',
    renderedFiles.join('\n---\n\n'),
    '',
  ].join('\n');

  return {
    markdown,
    files,
    source: {
      repository: `https://github.com/${config.owner}/${config.repo}`,
      defaultBranch,
      commitSha,
      includedFileCount: files.length,
    },
  };
}

function renderRepoFile(filePath, content) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.md') {
    return [`## ${filePath}`, '', `Source file: ${filePath}`, '', content.trim(), ''].join('\n');
  }

  return [`## ${filePath}`, '', `Source file: ${filePath}`, '', fenced(content.trimEnd(), languageForPath(filePath)), ''].join('\n');
}

async function fetchText(url, options = {}) {
  return fetchWithRetry(url, {
    headers: {
      'user-agent': USER_AGENT,
      accept: options.accept || '*/*',
    },
  }).then((response) => response.text());
}

async function fetchJson(url) {
  return fetchWithRetry(url, {
    headers: {
      'user-agent': USER_AGENT,
      accept: 'application/vnd.github+json',
    },
  }).then((response) => response.json());
}

async function fetchWithRetry(url, options, retries = 3) {
  let lastError;

  for (let attempt = 1; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);

    try {
      const response = await fetch(url, { ...options, signal: controller.signal });
      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await sleep(250 * attempt);
      }
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error(`Failed to fetch ${url}: ${lastError?.message || lastError}`);
}

function rawGithubUrl(owner, repo, ref, filePath) {
  const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
  return `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${encodedPath}`;
}

function fenced(content, language = '') {
  const backtickRuns = content.match(/`{3,}/g) || [];
  const fenceLength = Math.max(3, ...backtickRuns.map((run) => run.length + 1));
  const fence = '`'.repeat(fenceLength);
  return `${fence}${language}\n${content}\n${fence}`;
}

function languageForPath(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const languages = {
    '.go': 'go',
    '.ts': 'ts',
    '.js': 'js',
    '.json': 'json',
    '.yaml': 'yaml',
    '.yml': 'yaml',
    '.http': 'http',
    '.mod': 'go',
  };
  return languages[ext] || '';
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeMarkdown(value) {
  return String(value).replace(/([\\[\]])/g, '\\$1');
}

function cleanInlineText(value) {
  return String(value).replace(/\s+/g, ' ').trim();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
