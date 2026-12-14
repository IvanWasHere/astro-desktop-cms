export namespace astro {
	
	export class CVal {
	    kind: string;
	    str?: string;
	    num?: number;
	    bool?: boolean;
	    code?: string;
	    keys?: string[];
	    entries?: CVal[];
	
	    static createFrom(source: any = {}) {
	        return new CVal(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kind = source["kind"];
	        this.str = source["str"];
	        this.num = source["num"];
	        this.bool = source["bool"];
	        this.code = source["code"];
	        this.keys = source["keys"];
	        this.entries = this.convertValues(source["entries"], CVal);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Field {
	    name: string;
	    type: string;
	    optional: boolean;
	    default: string;
	    options: string[];
	    code: string;
	
	    static createFrom(source: any = {}) {
	        return new Field(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.type = source["type"];
	        this.optional = source["optional"];
	        this.default = source["default"];
	        this.options = source["options"];
	        this.code = source["code"];
	    }
	}
	export class Collection {
	    name: string;
	    folder: string;
	    kind: string;
	    pattern: string;
	    fields: Field[];
	    schemaSource: string;
	    schemaCode: string;
	    translatable: boolean;
	    entryCount: number;
	
	    static createFrom(source: any = {}) {
	        return new Collection(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.folder = source["folder"];
	        this.kind = source["kind"];
	        this.pattern = source["pattern"];
	        this.fields = this.convertValues(source["fields"], Field);
	        this.schemaSource = source["schemaSource"];
	        this.schemaCode = source["schemaCode"];
	        this.translatable = source["translatable"];
	        this.entryCount = source["entryCount"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class CollectionSpec {
	    name: string;
	    folder: string;
	    entryType: string;
	    translatable: boolean;
	    fields: Field[];
	
	    static createFrom(source: any = {}) {
	        return new CollectionSpec(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.folder = source["folder"];
	        this.entryType = source["entryType"];
	        this.translatable = source["translatable"];
	        this.fields = this.convertValues(source["fields"], Field);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ConfigExport {
	    name: string;
	    value: CVal;
	
	    static createFrom(source: any = {}) {
	        return new ConfigExport(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.value = this.convertValues(source["value"], CVal);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ConfigDoc {
	    path: string;
	    format: string;
	    exports: ConfigExport[];
	    raw: string;
	    hash: string;
	
	    static createFrom(source: any = {}) {
	        return new ConfigDoc(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.format = source["format"];
	        this.exports = this.convertValues(source["exports"], ConfigExport);
	        this.raw = source["raw"];
	        this.hash = source["hash"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class ConfigFileInfo {
	    path: string;
	    name: string;
	    group: string;
	    format: string;
	    exports: number;
	
	    static createFrom(source: any = {}) {
	        return new ConfigFileInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.name = source["name"];
	        this.group = source["group"];
	        this.format = source["format"];
	        this.exports = source["exports"];
	    }
	}
	export class EntryData {
	    path: string;
	    collection: string;
	    slug: string;
	    locale: string;
	    format: string;
	    fields: Record<string, any>;
	    fieldOrder: string[];
	    body: string;
	    hasBody: boolean;
	    raw: string;
	    hash: string;
	    translations: Record<string, string>;
	
	    static createFrom(source: any = {}) {
	        return new EntryData(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.collection = source["collection"];
	        this.slug = source["slug"];
	        this.locale = source["locale"];
	        this.format = source["format"];
	        this.fields = source["fields"];
	        this.fieldOrder = source["fieldOrder"];
	        this.body = source["body"];
	        this.hasBody = source["hasBody"];
	        this.raw = source["raw"];
	        this.hash = source["hash"];
	        this.translations = source["translations"];
	    }
	}
	export class EntryRow {
	    slug: string;
	    title: string;
	    date: string;
	    draft: boolean;
	    path: string;
	    locales: Record<string, string>;
	    modified: string;
	
	    static createFrom(source: any = {}) {
	        return new EntryRow(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.slug = source["slug"];
	        this.title = source["title"];
	        this.date = source["date"];
	        this.draft = source["draft"];
	        this.path = source["path"];
	        this.locales = source["locales"];
	        this.modified = source["modified"];
	    }
	}
	
	export class Page {
	    title: string;
	    file: string;
	    url: string;
	    locale: string;
	    type: string;
	
	    static createFrom(source: any = {}) {
	        return new Page(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.file = source["file"];
	        this.url = source["url"];
	        this.locale = source["locale"];
	        this.type = source["type"];
	    }
	}
	export class ProjectInfo {
	    name: string;
	    astroVersion: string;
	    configFile: string;
	    contentConfig: string;
	    legacyContent: boolean;
	    base: string;
	    siteUrl: string;
	    locales: string[];
	    defaultLocale: string;
	    packageManager: string;
	    hasNodeModules: boolean;
	    hasGit: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ProjectInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.astroVersion = source["astroVersion"];
	        this.configFile = source["configFile"];
	        this.contentConfig = source["contentConfig"];
	        this.legacyContent = source["legacyContent"];
	        this.base = source["base"];
	        this.siteUrl = source["siteUrl"];
	        this.locales = source["locales"];
	        this.defaultLocale = source["defaultLocale"];
	        this.packageManager = source["packageManager"];
	        this.hasNodeModules = source["hasNodeModules"];
	        this.hasGit = source["hasGit"];
	    }
	}

}

export namespace gitsvc {
	
	export class FileStatus {
	    path: string;
	    code: string;
	
	    static createFrom(source: any = {}) {
	        return new FileStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.code = source["code"];
	    }
	}
	export class PushResult {
	    ok: boolean;
	    output: string;
	    reason: string;
	    help: string;
	
	    static createFrom(source: any = {}) {
	        return new PushResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.output = source["output"];
	        this.reason = source["reason"];
	        this.help = source["help"];
	    }
	}
	export class Status {
	    available: boolean;
	    isRepo: boolean;
	    branch: string;
	    upstream: string;
	    remote: string;
	    ahead: number;
	    behind: number;
	    files: FileStatus[];
	    lastCommit: string;
	    lastTime: string;
	
	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.available = source["available"];
	        this.isRepo = source["isRepo"];
	        this.branch = source["branch"];
	        this.upstream = source["upstream"];
	        this.remote = source["remote"];
	        this.ahead = source["ahead"];
	        this.behind = source["behind"];
	        this.files = this.convertValues(source["files"], FileStatus);
	        this.lastCommit = source["lastCommit"];
	        this.lastTime = source["lastTime"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace main {
	
	export class EntrySave {
	    collection: string;
	    path: string;
	    fields: Record<string, any>;
	    fieldOrder: string[];
	    body: string;
	    baseHash: string;
	    force: boolean;
	
	    static createFrom(source: any = {}) {
	        return new EntrySave(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.collection = source["collection"];
	        this.path = source["path"];
	        this.fields = source["fields"];
	        this.fieldOrder = source["fieldOrder"];
	        this.body = source["body"];
	        this.baseHash = source["baseHash"];
	        this.force = source["force"];
	    }
	}
	export class FolderInspection {
	    path: string;
	    isAstro: boolean;
	    name: string;
	    hasGit: boolean;
	    suggestedMode: string;
	    astroVersion: string;
	    collections: number;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new FolderInspection(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.isAstro = source["isAstro"];
	        this.name = source["name"];
	        this.hasGit = source["hasGit"];
	        this.suggestedMode = source["suggestedMode"];
	        this.astroVersion = source["astroVersion"];
	        this.collections = source["collections"];
	        this.error = source["error"];
	    }
	}
	export class SaveResult {
	    ok: boolean;
	    conflict: boolean;
	    diskRaw: string;
	    newRaw: string;
	    hash: string;
	
	    static createFrom(source: any = {}) {
	        return new SaveResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.conflict = source["conflict"];
	        this.diskRaw = source["diskRaw"];
	        this.newRaw = source["newRaw"];
	        this.hash = source["hash"];
	    }
	}
	export class SiteCard {
	    site: registry.Site;
	    exists: boolean;
	    astroVersion: string;
	    isRepo: boolean;
	    branch: string;
	    changedFiles: number;
	    entryCount: number;
	    mediaCount: number;
	    devStatus: string;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new SiteCard(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.site = this.convertValues(source["site"], registry.Site);
	        this.exists = source["exists"];
	        this.astroVersion = source["astroVersion"];
	        this.isRepo = source["isRepo"];
	        this.branch = source["branch"];
	        this.changedFiles = source["changedFiles"];
	        this.entryCount = source["entryCount"];
	        this.mediaCount = source["mediaCount"];
	        this.devStatus = source["devStatus"];
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SiteDetail {
	    site: registry.Site;
	    project: astro.ProjectInfo;
	    git: gitsvc.Status;
	    collections: astro.Collection[];
	    dev: proc.Info;
	
	    static createFrom(source: any = {}) {
	        return new SiteDetail(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.site = this.convertValues(source["site"], registry.Site);
	        this.project = this.convertValues(source["project"], astro.ProjectInfo);
	        this.git = this.convertValues(source["git"], gitsvc.Status);
	        this.collections = this.convertValues(source["collections"], astro.Collection);
	        this.dev = this.convertValues(source["dev"], proc.Info);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace media {
	
	export class File {
	    path: string;
	    name: string;
	    folder: string;
	    root: string;
	    kind: string;
	    size: number;
	    width: number;
	    height: number;
	    modified: string;
	    url: string;
	    usedIn: string[];
	
	    static createFrom(source: any = {}) {
	        return new File(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.name = source["name"];
	        this.folder = source["folder"];
	        this.root = source["root"];
	        this.kind = source["kind"];
	        this.size = source["size"];
	        this.width = source["width"];
	        this.height = source["height"];
	        this.modified = source["modified"];
	        this.url = source["url"];
	        this.usedIn = source["usedIn"];
	    }
	}

}

export namespace proc {
	
	export class Info {
	    siteId: string;
	    status: string;
	    port: number;
	    url: string;
	    error: string;
	    task: string;
	
	    static createFrom(source: any = {}) {
	        return new Info(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.siteId = source["siteId"];
	        this.status = source["status"];
	        this.port = source["port"];
	        this.url = source["url"];
	        this.error = source["error"];
	        this.task = source["task"];
	    }
	}

}

export namespace registry {
	
	export class Site {
	    id: string;
	    name: string;
	    path: string;
	    mode: string;
	    deployHook: string;
	    lastPublished: string;
	    mediaRoots: string[];
	    devPort: number;
	    addedAt: string;
	
	    static createFrom(source: any = {}) {
	        return new Site(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.path = source["path"];
	        this.mode = source["mode"];
	        this.deployHook = source["deployHook"];
	        this.lastPublished = source["lastPublished"];
	        this.mediaRoots = source["mediaRoots"];
	        this.devPort = source["devPort"];
	        this.addedAt = source["addedAt"];
	    }
	}

}

