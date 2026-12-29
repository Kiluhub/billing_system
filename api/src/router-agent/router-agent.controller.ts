import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { PrismaService } from '../database/prisma.service';
import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Param,
  Post,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { RouterAgentService } from './router-agent.service';

@Controller('router-agent')
@Public()
export class RouterAgentController {
  constructor(
    private readonly service: RouterAgentService,
    private readonly prisma: PrismaService,
  ) {}

  // 1. Receive periodic heartbeat messages from the MikroTik agent.
  @Post(':routerId/heartbeat')
  heartbeat(
    @Param('routerId') id: string,
    @Headers('authorization') authorization: string,
    @Headers('x-agent-version') version?: string,
  ) {
    return this.service.heartbeat(id, authorization, version);
  }

  // 2. Retrieve pending instructions assigned to this router.
  @Get(':routerId/operations')
  operations(
    @Param('routerId') id: string,
    @Headers('authorization') authorization: string,
  ) {
    return this.service.claimOperations(id, authorization);
  }

  // 3. Report whether a router operation succeeded or failed.
  @Post(':routerId/operations/:opId/ack')
  acknowledge(
    @Param('routerId') id: string,
    @Param('opId') opId: string,
    @Headers('authorization') authorization: string,
    @Body() body: { success?: boolean; error?: string },
  ) {
    return this.service.acknowledge(id, opId, authorization, body);
  }

  // 4. Authenticate the provisioning token and identify its router.
  // The database stores only the SHA256 hash of the agent token.
  private async findProvisionRouter(token: string) {
    if (!token || token.length < 32 || token.length > 128) {
      throw new NotFoundException('Router not found');
    }

    const tokenHash = createHash('sha256').update(token).digest('hex');

    const router = await this.prisma.router.findFirst({
      where: {
        agentTokenHash: tokenHash,
        agentEnabled: true,
        isActive: true,
      },
      select: {
        id: true,
        portalToken: true,
      },
    });

    if (!router?.portalToken) {
      throw new NotFoundException('Router not found');
    }

    return router;
  }

  // 5. Generate a personalized agent script for this MikroTik.
  // Replaces the template placeholders with actual router credentials
  // and adds access to the external portal and API.
  @Get('provision/:token')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  async provisionAgent(@Param('token') token: string) {
    const router = await this.findProvisionRouter(token);
    const portalToken = router.portalToken;

    if (!portalToken) {
      throw new NotFoundException('Router portal token not found');
    }

    // Central frontend URL configured in the Render environment.
    const frontendUrl = process.env.PUBLIC_FRONTEND_URL?.replace(/\/+$/, '');

    if (!frontendUrl) {
      throw new InternalServerErrorException(
        'PUBLIC_FRONTEND_URL is not configured',
      );
    }

    // Public API URL used by the MikroTik agent.
    const apiBaseUrl = (
      process.env.PUBLIC_API_URL ||
      'https://billing-system-8z59.onrender.com/api/v1'
    ).replace(/\/+$/, '');

    // Load the reusable agent template.
    const templatePath = join(__dirname, '../../public/netflow-agent.rsc');
    let script = readFileSync(templatePath, 'utf8');

    // Personalize the template for this specific router.
    script = script
      .replaceAll('__FRONTEND_URL__', frontendUrl)
      .replaceAll('__API_BASE_URL__', apiBaseUrl)
      .replaceAll('__ROUTER_ID__', router.id)
      .replaceAll('__PORTAL_TOKEN__', portalToken)
      .replaceAll('__AGENT_TOKEN__', token);

    // Allow customers to reach NetFlow before HotSpot authentication.
    const frontendHost = new URL(frontendUrl).hostname;
    const apiHost = new URL(apiBaseUrl).hostname;

    script += `
/ip hotspot walled-garden remove [find comment="NetFlow portal access"]
/ip hotspot walled-garden add action=allow dst-host="${frontendHost}" comment="NetFlow portal access"
/ip hotspot walled-garden add action=allow dst-host="${apiHost}" comment="NetFlow portal access"
`;

    return script;
  }

  // 6. Generate the MikroTik HotSpot login page.
  // MikroTik serves this page to unauthenticated Wi-Fi customers.
  // The page redirects them to their router-specific NetFlow portal.
  @Get('provision/:token/hotspot-login.html')
  @Header('Content-Type', 'text/html; charset=utf-8')
  async provisionHotspotLogin(@Param('token') token: string) {
    const router = await this.findProvisionRouter(token);
    const portalToken = router.portalToken;

    if (!portalToken) {
      throw new NotFoundException('Router portal token not found');
    }

    // Use the central frontend URL instead of hardcoding a domain.
    const frontendUrl = process.env.PUBLIC_FRONTEND_URL?.replace(/\/+$/, '');

    if (!frontendUrl) {
      throw new InternalServerErrorException(
        'PUBLIC_FRONTEND_URL is not configured',
      );
    }

    // Read the original HotSpot HTML template.
    const templatePath = join(__dirname, '../../public/hotspot-login.html');

    // Build the unique portal URL for this router.
    const portalUrl = `${frontendUrl}/connect/${portalToken}`;

    // Replace __PORTAL_URL__ and return the generated HTML.
    return readFileSync(templatePath, 'utf8').replaceAll(
      '__PORTAL_URL__',
      portalUrl,
    );
  }
}
