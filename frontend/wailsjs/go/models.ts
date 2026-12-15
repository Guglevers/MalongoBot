export namespace main {
	
	export class AlertRequest {
	    logoHash: string;
	    title: string;
	    subtitle: string;
	    soundHash: string;
	    tag: string;
	
	    static createFrom(source: any = {}) {
	        return new AlertRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.logoHash = source["logoHash"];
	        this.title = source["title"];
	        this.subtitle = source["subtitle"];
	        this.soundHash = source["soundHash"];
	        this.tag = source["tag"];
	    }
	}
	export class ObsStatus {
	    url: string;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new ObsStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.url = source["url"];
	        this.error = source["error"];
	    }
	}

}

export namespace store {
	
	export class MediaItem {
	    hash: string;
	    kind: string;
	    name: string;
	    mime: string;
	    size: number;
	    durationMs: number;
	    inPool: boolean;
	    addedAt: number;
	
	    static createFrom(source: any = {}) {
	        return new MediaItem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.hash = source["hash"];
	        this.kind = source["kind"];
	        this.name = source["name"];
	        this.mime = source["mime"];
	        this.size = source["size"];
	        this.durationMs = source["durationMs"];
	        this.inPool = source["inPool"];
	        this.addedAt = source["addedAt"];
	    }
	}
	export class Library {
	    sounds: MediaItem[];
	    logos: MediaItem[];
	
	    static createFrom(source: any = {}) {
	        return new Library(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.sounds = this.convertValues(source["sounds"], MediaItem);
	        this.logos = this.convertValues(source["logos"], MediaItem);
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
	
	export class RecentRoom {
	    code: string;
	    name: string;
	    lastJoined: number;
	
	    static createFrom(source: any = {}) {
	        return new RecentRoom(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.code = source["code"];
	        this.name = source["name"];
	        this.lastJoined = source["lastJoined"];
	    }
	}
	export class Settings {
	    nickname: string;
	    language: string;
	    volume: number;
	    alertDurationMs: number;
	    defaultDurationMin: number;
	    recentRooms: RecentRoom[];
	    turnUrl: string;
	    turnUser: string;
	    turnPass: string;
	    obsPort: number;
	    skipUpdateCheck: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Settings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.nickname = source["nickname"];
	        this.language = source["language"];
	        this.volume = source["volume"];
	        this.alertDurationMs = source["alertDurationMs"];
	        this.defaultDurationMin = source["defaultDurationMin"];
	        this.recentRooms = this.convertValues(source["recentRooms"], RecentRoom);
	        this.turnUrl = source["turnUrl"];
	        this.turnUser = source["turnUser"];
	        this.turnPass = source["turnPass"];
	        this.obsPort = source["obsPort"];
	        this.skipUpdateCheck = source["skipUpdateCheck"];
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

