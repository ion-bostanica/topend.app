workspace "TopEnd" "Open source personal fitness app — learning-in-public" {

    model {
        user = person "Owner" "The only user of the first release; signs in with their Google account on phone and laptop"

        mobileApp = softwareSystem "TopEnd Mobile App" "Future client — descoped for now" {
            tags "Future"
        }

        topend = softwareSystem "TopEnd" "Personal fitness platform" {
            webApp = container "Web app" "Installable web app (PWA) for phone and laptop: sign-in screen and app shell; served from the API's jar at the same address" "HTML, CSS, ES modules, service worker"
            api = container "API" "Spring Boot 4 / WebFlux, hexagonal per-feature modules" "Java 26, Spring AI 2" {
                controller = component "NutritionController" "/api/nutrition: POST proposals (multipart photo | JSON text), POST meals, PUT and DELETE meals/{id}, GET days"
                service = component "ConsumptionService" "Use case orchestration; proposals, photos, meals and their versions are stored in MongoDB"
                extraction = component "Extraction adapters" "Anthropic / OpenAI vision + tool-calling agent"
                foodTool = component "FoodSearchTool" "@Tool the model calls once to resolve every food on the plate"
                fdcClient = component "FdcClient" "WebClient consumer of USDA FDC search API"
                targets = component "TargetsService" "Profile, target settings and daily targets; the profile holds the owner's time zone"
                care = component "Care module" "/api/care/plans: plans for medication and supplements, care routines, every version of them, and what is due on a day"
                wearable = component "Wearable module" "Nights, recovery measures and activities from Garmin, one record per day and per activity (docs/dbml/wearable.dbml), and the state of the sync with the owner's Garmin key; an erase stops the sync before a record moves"
                data = component "Data module" "/api/nutrition/export and /api/nutrition/data/{part}: export, erase and replacement of the backups, for the records each feature module hands it"
                security = component "Security" "Google sign-in (authorization code), server-side session cookie, owner-only check at sign-in and on every /api request; /api answers 401 without the owner's session"
            }
            db = container "MongoDB" "Runs in the production compose with its own credentials and no published port; encrypts its files with TopEnd's own key, a deploy secret whose second copy the owner keeps. Records are stored from step 2" "Percona Server for MongoDB 8.0" {
                tags "Database"
            }
            backups = container "Backup jobs" "Daily and after an erase: a dump encrypted with TopEnd's own key before it is written, and its copy outside the server; each place keeps seven" "systemd user units, mongodump, gpg, rclone"
        }

        anthropic = softwareSystem "Anthropic API" "Claude vision + tool use" {
            tags "External"
        }
        openai = softwareSystem "OpenAI API" "GPT vision + tool use" {
            tags "External"
        }
        google = softwareSystem "Google sign-in" "OAuth 2.0 / OpenID Connect identity provider" {
            tags "External"
        }
        fdc = softwareSystem "USDA FoodData Central" "Authoritative food & nutrient database (free API)" {
            tags "External"
        }

        garmin = softwareSystem "Garmin personal API" "Sleep, recovery and activities of the owner's watch, read with a key the owner makes in Garmin Connect (ADR 0021)" {
            tags "External"
        }

        storage = softwareSystem "Oracle Object Storage" "The owner's private bucket for the encrypted backups, without versions; its access key reaches this bucket only" {
            tags "External"
        }

        user -> topend "Signs in, posts meal photo / confirmed consumption" "HTTPS"
        user -> google "Signs in with their Google account" "HTTPS"
        topend -> google "Authorization-code sign-in" "HTTPS"
        mobileApp -> topend "Will call" "HTTPS"
        topend -> anthropic "Vision extraction + tool-use loop" "HTTPS"
        topend -> openai "Vision extraction + tool-use loop" "HTTPS"
        topend -> fdc "GET /v1/foods/search" "HTTPS"
        topend -> garmin "Reads nights and activities" "HTTPS"
        topend -> storage "Copies the encrypted backups" "HTTPS, S3-compatible"

        user -> webApp "Opens and installs" "HTTPS"
        webApp -> api "GET /api/me, /api/nutrition/*, /api/care/*; session cookie + CSRF header" "HTTPS, same origin"
        webApp -> google "Redirects to Google's sign-in" "HTTPS"
        api -> google "Exchanges the authorization code for the ID token" "HTTPS"
        api -> anthropic "chat w/ image + tools"
        api -> openai "chat w/ image + tools"
        api -> fdc "food search"
        api -> garmin "reads nights and activities with the owner's key" "HTTPS"
        api -> db "Connects as the topend user" "MongoDB wire protocol"
        backups -> db "Dumps as the topend user" "MongoDB wire protocol"
        backups -> storage "Copies the encrypted archives, deletes the old ones" "HTTPS, S3-compatible"

        security -> controller "admits only the owner's session"
        security -> care "admits only the owner's session"
        security -> data "admits only the owner's session"
        controller -> service "delegates"
        care -> targets "reads the profile's time zone"
        care -> data "hands its records"
        wearable -> data "hands its records, and stops its sync before an erase"
        service -> data "hands its records"
        targets -> data "hands its records"
        service -> extraction "VisionExtractionPort"
        extraction -> foodTool "model invokes"
        foodTool -> fdcClient "delegates"
    }

    views {
        systemContext topend "SystemContext" {
            include *
            autolayout lr
        }
        container topend "Containers" {
            include *
            autolayout lr
        }
        styles {
            element "Person" {
                shape person
                background #1168bd
                color #ffffff
            }
            element "Software System" {
                background #1168bd
                color #ffffff
            }
            element "External" {
                background #999999
                color #ffffff
            }
            element "Future" {
                background #cccccc
                color #333333
                border dashed
            }
            element "Container" {
                background #438dd5
                color #ffffff
            }
            element "Database" {
                shape cylinder
            }
        }
    }
}
