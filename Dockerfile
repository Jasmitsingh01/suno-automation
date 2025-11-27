# Use official AWS Lambda Node.js 18 base image
FROM public.ecr.aws/lambda/nodejs:18

# Install Chrome dependencies and utilities
RUN yum install -y \
    wget \
    unzip \
    tar \
    gzip \
    # Chrome runtime dependencies
    atk \
    cups-libs \
    gtk3 \
    libXcomposite \
    libXcursor \
    libXdamage \
    libXext \
    libXi \
    libXrandr \
    libXScrnSaver \
    libXtst \
    pango \
    alsa-lib \
    at-spi2-atk \
    nss \
    liberation-fonts \
    xdg-utils \
    # Additional dependencies for puppeteer-real-browser
    dbus-glib \
    dbus-glib-devel \
    # Clean cache to reduce image size
    && yum clean all \
    && rm -rf /var/cache/yum

# Download and install Google Chrome Stable
RUN wget -q https://dl.google.com/linux/direct/google-chrome-stable_current_x86_64.rpm \
    && yum install -y ./google-chrome-stable_current_x86_64.rpm \
    && rm -f google-chrome-stable_current_x86_64.rpm

# Verify Chrome installation
RUN google-chrome --version

# Set working directory to Lambda task root
WORKDIR ${LAMBDA_TASK_ROOT}

# Copy package files first (for better Docker layer caching)
COPY package.json package-lock.json* ./

# Install production dependencies
RUN npm ci --production --no-audit --no-fund \
    && npm cache clean --force

# Copy application source code
COPY index.js ./
COPY lambda.js ./
COPY AudioSuno.js ./

# Create .env placeholder (will be overridden by Lambda environment variables)
RUN touch .env

# Set environment variables for Puppeteer
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome \
    CHROME_BIN=/usr/bin/google-chrome \
    CHROME_PATH=/usr/bin/google-chrome \
    # Lambda-specific optimizations
    NODE_ENV=production \
    # Increase memory for V8
    NODE_OPTIONS="--max-old-space-size=2048"

# Set Lambda handler to lambda.js
CMD ["lambda.handler"]
