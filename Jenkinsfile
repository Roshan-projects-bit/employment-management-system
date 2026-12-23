pipeline {
    agent {
        label 'docker'
    }
    parameters{
        choice(
            name: 'DEPLOY_ACTION',
            choices: ['Deploy', 'Rollback'],
            description: 'Choose normal deployment or rollback'
        )

        string(
            name: 'ROLLBACK_TAG',
            defaultValue: '',
            description: 'Previous image tag to restore, e.g. 15'
        )
    }
    environment {
        DOCKERHUB_NAMESPACE = 'roshandockerdesktop'
    }

    stages {

        stage('Verify Database') {
            steps {
                withCredentials([
                    usernamePassword(
                        credentialsId: 'ems-db-credentials',
                        usernameVariable: 'DB_USERNAME',
                        passwordVariable: 'DB_PASSWORD'
                    )
                ]) {
                    powershell '''
                        $ErrorActionPreference = 'Stop'

                        docker compose up -d database

                        if ($LASTEXITCODE -ne 0) {
                            throw "Failed to start PostgreSQL."
                        }

                        $healthy = $false

                        for ($i = 1; $i -le 30; $i++) {
                            $status = docker inspect --format '{{.State.Health.Status}}' ems-postgres

                            if ($LASTEXITCODE -eq 0 -and $status -eq "healthy") {
                                $healthy = $true
                                break
                            }

                            Start-Sleep -Seconds 5
                        }

                        if (-not $healthy) {
                            throw "PostgreSQL health check failed."
                        }

                        docker exec -e "PGPASSWORD=$env:DB_PASSWORD" ems-postgres psql -h 127.0.0.1 -U $env:DB_USERNAME -d ems_db -c "SELECT 1;"

                        if ($LASTEXITCODE -ne 0) {
                            throw "Database credential verification failed."
                        }

                        Write-Host "Database is ready."
                    '''
                }
            }
        }

        stage('Backend Build & Test') {
            steps {
                dir('backend/e-m-s') {
                    withCredentials([
                        usernamePassword(
                            credentialsId: 'ems-db-credentials',
                            usernameVariable: 'DB_USERNAME',
                            passwordVariable: 'DB_PASSWORD'
                        )
                    ]) {
                        withEnv([
                            'SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5432/ems_db',
                            'JAVA_TOOL_OPTIONS=-Duser.timezone=Asia/Kathmandu'
                        ]) {
                            powershell '''
                                $ErrorActionPreference = 'Stop'

                                $env:SPRING_DATASOURCE_USERNAME = $env:DB_USERNAME
                                $env:SPRING_DATASOURCE_PASSWORD = $env:DB_PASSWORD

                                mvn -B clean verify

                                if ($LASTEXITCODE -ne 0) {
                                    throw "Backend build or tests failed."
                                }
                            '''
                        }
                    }
                }
            }
        }

        stage('Frontend Build & Test') {
            steps {
                dir('frontend/ems') {
                    powershell '''
                        $ErrorActionPreference = 'Stop'

                        npm ci

                        if ($LASTEXITCODE -ne 0) {
                            throw "npm ci failed."
                        }

                        npm test -- --watch=false

                        if ($LASTEXITCODE -ne 0) {
                            throw "Frontend tests failed."
                        }

                        npm run build

                        if ($LASTEXITCODE -ne 0) {
                            throw "Frontend build failed."
                        }
                    '''
                }
            }
        }

        stage('Build Docker Images') {
            steps {
                powershell '''
                    $ErrorActionPreference = 'Stop'

                    $backendImage = "$env:DOCKERHUB_NAMESPACE/ems-backend"
                    $frontendImage = "$env:DOCKERHUB_NAMESPACE/ems-frontend"

                    docker build `
                        -t "${backendImage}:$env:BUILD_NUMBER" `
                        -t "${backendImage}:latest" `
                        ./backend/e-m-s

                    if ($LASTEXITCODE -ne 0) {
                        throw "Backend Docker build failed."
                    }

                    docker build `
                        -t "${frontendImage}:$env:BUILD_NUMBER" `
                        -t "${frontendImage}:latest" `
                        ./frontend/ems

                    if ($LASTEXITCODE -ne 0) {
                        throw "Frontend Docker build failed."
                    }
                '''
            }
        }

        stage('Push to Docker Hub') {
            steps {
                withCredentials([
                    usernamePassword(
                        credentialsId: 'dockerhub-pat',
                        usernameVariable: 'DOCKERHUB_USER',
                        passwordVariable: 'DOCKERHUB_PASS'
                    )
                ]) {
                    powershell '''
                        $ErrorActionPreference = 'Stop'

                        $user = $env:DOCKERHUB_USER.Trim()
                        $pass = $env:DOCKERHUB_PASS.Trim()

                        $backendImage = "$env:DOCKERHUB_NAMESPACE/ems-backend"
                        $frontendImage = "$env:DOCKERHUB_NAMESPACE/ems-frontend"

                        $tokenFile = Join-Path $env:WORKSPACE "token.tmp"
                        $loggedIn = $false

                        try {
                            [System.IO.File]::WriteAllText($tokenFile, $pass)

                            cmd /c "docker login --username $user --password-stdin < `"$tokenFile`""

                            if ($LASTEXITCODE -ne 0) {
                                throw "Docker Hub login failed."
                            }

                            $loggedIn = $true

                            docker push "${backendImage}:$env:BUILD_NUMBER"
                            if ($LASTEXITCODE -ne 0) {
                                throw "Backend version push failed."
                            }

                            docker push "${backendImage}:latest"
                            if ($LASTEXITCODE -ne 0) {
                                throw "Backend latest push failed."
                            }

                            docker push "${frontendImage}:$env:BUILD_NUMBER"
                            if ($LASTEXITCODE -ne 0) {
                                throw "Frontend version push failed."
                            }

                            docker push "${frontendImage}:latest"
                            if ($LASTEXITCODE -ne 0) {
                                throw "Frontend latest push failed."
                            }

                            Write-Host "All images pushed successfully."
                        }
                        finally {
                            Remove-Item $tokenFile -Force -ErrorAction SilentlyContinue

                            if ($loggedIn) {
                                docker logout
                            }
                        }
                    '''
                }
            }
        }

        stage('Deploy') {
            when {
                expression {
                    params.DEPLOY_ACTION == 'Deploy'
                }
            }
            steps {
                withCredentials([
                    usernamePassword(
                        credentialsId: 'dockerhub-pat',
                        usernameVariable: 'DOCKERHUB_USER',
                        passwordVariable: 'DOCKERHUB_PASS'
                    ),
                    usernamePassword(
                        credentialsId: 'ems-db-credentials',
                        usernameVariable: 'DB_USERNAME',
                        passwordVariable: 'DB_PASSWORD'
                    )
                ]) {
                    withEnv([
                        "IMAGE_TAG=${env.BUILD_NUMBER}",
                        'POSTGRES_DB=ems_db',
                        'SPRING_DATASOURCE_URL=jdbc:postgresql://database:5432/ems_db'
                    ]) {
                        powershell '''
                            $ErrorActionPreference = 'Stop'

                            $env:POSTGRES_USER = $env:DB_USERNAME
                            $env:POSTGRES_PASSWORD = $env:DB_PASSWORD
                            $env:SPRING_DATASOURCE_USERNAME = $env:DB_USERNAME
                            $env:SPRING_DATASOURCE_PASSWORD = $env:DB_PASSWORD

                            $user = $env:DOCKERHUB_USER.Trim()
                            $pass = $env:DOCKERHUB_PASS.Trim()

                            $tokenFile = Join-Path $env:WORKSPACE "token.tmp"
                            $loggedIn = $false

                            try {
                                [System.IO.File]::WriteAllText($tokenFile, $pass)

                                cmd /c "docker login --username $user --password-stdin < `"$tokenFile`""

                                if ($LASTEXITCODE -ne 0) {
                                    throw "Docker Hub login failed."
                                }

                                $loggedIn = $true

                                docker compose config

                                if ($LASTEXITCODE -ne 0) {
                                    throw "Docker Compose configuration is invalid."
                                }

                                docker compose pull

                                if ($LASTEXITCODE -ne 0) {
                                    throw "Docker image pull failed."
                                }

                                docker compose up -d --remove-orphans

                                if ($LASTEXITCODE -ne 0) {
                                    throw "Docker Compose deployment failed."
                                }

                                docker compose ps

                                Write-Host "EMS deployment completed successfully."
                            }
                            finally {
                                Remove-Item $tokenFile -Force -ErrorAction SilentlyContinue

                                if ($loggedIn) {
                                    docker logout
                                }
                            }
                        '''
                    }
                }
            }
        }

        stage('Rollback') {
            when {
                expression {
                    params.DEPLOY_ACTION == 'Rollback'
                }
            }
            steps {
                script {
                    if (!params.ROLLBACK_TAG?.trim()) {
                        error 'Please provide a ROLLBACK_TAG.'
                    }
                }

                withCredentials([
                    usernamePassword(
                        credentialsId: 'dockerhub-pat',
                        usernameVariable: 'DOCKERHUB_USER',
                        passwordVariable: 'DOCKERHUB_PASS'
                    ),
                    usernamePassword(
                        credentialsId: 'ems-db-credentials',
                        usernameVariable: 'DB_USERNAME',
                        passwordVariable: 'DB_PASSWORD'
                    )
                ]) {
                    withEnv([
                        "IMAGE_TAG=${params.ROLLBACK_TAG}",
                        'POSTGRES_DB=ems_db',
                        'SPRING_DATASOURCE_URL=jdbc:postgresql://database:5432/ems_db'
                    ]) {
                        powershell '''
                            $ErrorActionPreference = 'Stop'

                            Set-Location $env:WORKSPACE

                            $backendImage = "$env:DOCKERHUB_NAMESPACE/ems-backend"
                            $frontendImage = "$env:DOCKERHUB_NAMESPACE/ems-frontend"

                            $backendTag = "${backendImage}:$env:IMAGE_TAG"
                            $frontendTag = "${frontendImage}:$env:IMAGE_TAG"

                            $env:POSTGRES_USER = $env:DB_USERNAME
                            $env:POSTGRES_PASSWORD = $env:DB_PASSWORD
                            $env:SPRING_DATASOURCE_USERNAME = $env:DB_USERNAME
                            $env:SPRING_DATASOURCE_PASSWORD = $env:DB_PASSWORD

                            $user = $env:DOCKERHUB_USER.Trim()
                            $pass = $env:DOCKERHUB_PASS.Trim()
                            $tokenFile = Join-Path $env:WORKSPACE "token.tmp"

                            $loggedIn = $false

                            try {
                                [System.IO.File]::WriteAllText($tokenFile, $pass)

                                cmd /c "docker login --username $user --password-stdin < `"$tokenFile`""

                                if ($LASTEXITCODE -ne 0) {
                                    throw "Docker Hub login failed."
                                }

                                $loggedIn = $true

                                Write-Host "Checking availability of rollback images..."

                                docker pull $backendTag
                                $backendAvailable = ($LASTEXITCODE -eq 0)

                                docker pull $frontendTag
                                $frontendAvailable = ($LASTEXITCODE -eq 0)

                                if (-not $backendAvailable -or -not $frontendAvailable) {

                                    Write-Host "One or more old images are unavailable."
                                    Write-Host "Building replacement images from the current source."

                                    docker build -t $backendTag ./backend/e-m-s

                                    if ($LASTEXITCODE -ne 0) {
                                        throw "Backend image rebuild failed."
                                    }

                                    docker build -t $frontendTag ./frontend/ems

                                    if ($LASTEXITCODE -ne 0) {
                                        throw "Frontend image rebuild failed."
                                    }

                                    Write-Host "Pushing rebuilt images to Docker Hub..."

                                    docker push $backendTag

                                    if ($LASTEXITCODE -ne 0) {
                                        throw "Backend image push failed."
                                    }

                                    docker push $frontendTag

                                    if ($LASTEXITCODE -ne 0) {
                                        throw "Frontend image push failed."
                                    }
                                }
                                else {
                                    Write-Host "Both rollback images are available."
                                }

                                Write-Host "Deploying selected image tag: $env:IMAGE_TAG"

                                docker compose config

                                if ($LASTEXITCODE -ne 0) {
                                    throw "Docker Compose configuration is invalid."
                                }

                                docker compose up -d --no-build --remove-orphans

                                if ($LASTEXITCODE -ne 0) {
                                    throw "Rollback deployment failed."
                                }

                                docker compose ps

                                Write-Host "Rollback deployment completed."
                            }
                            finally {
                                Remove-Item $tokenFile -Force -ErrorAction SilentlyContinue

                                if ($loggedIn) {
                                    docker logout
                                }
                            }
                        '''
                    }
                }
            }
        }

    }

    post {
        success {
            echo 'EMS CI/CD pipeline completed successfully!'
        }

        failure {
            echo 'EMS CI/CD pipeline failed. Check the console output.'
        }
    }
}
