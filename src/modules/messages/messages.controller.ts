import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CreateConversationDto } from "./dto/create-conversation.dto";
import { SendMessageDto } from "./dto/send-message.dto";
import { MessagesService } from "./messages.service";

@ApiTags("messages")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("messages")
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Get("conversations")
  @ApiOperation({ summary: "List current user conversations" })
  findMine(@Req() req: any) {
    return this.messagesService.findConversations(
      req.user?.userId ?? req.user?.sub,
    );
  }

  @Get("conversations/:id")
  @ApiOperation({ summary: "Get a conversation and its messages" })
  findOne(@Req() req: any, @Param("id") conversationId: string) {
    return this.messagesService.findConversation(
      req.user?.userId ?? req.user?.sub,
      conversationId,
    );
  }

  @Post("conversations")
  @ApiOperation({ summary: "Start a conversation" })
  create(@Req() req: any, @Body() dto: CreateConversationDto) {
    return this.messagesService.createConversation(
      req.user?.userId ?? req.user?.sub,
      dto,
    );
  }

  @Post("conversations/:id/messages")
  @ApiOperation({ summary: "Send a message in a conversation" })
  send(
    @Req() req: any,
    @Param("id") conversationId: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.messagesService.sendMessage(
      req.user?.userId ?? req.user?.sub,
      conversationId,
      dto,
    );
  }

  @Delete("conversations/:id")
  @ApiOperation({ summary: "Delete a conversation and all its messages" })
  remove(@Req() req: any, @Param("id") conversationId: string) {
    return this.messagesService.deleteConversation(
      req.user?.userId ?? req.user?.sub,
      conversationId,
    );
  }

  @Patch("conversations/:id/read")
  @ApiOperation({ summary: "Mark received messages as read" })
  markRead(@Req() req: any, @Param("id") conversationId: string) {
    return this.messagesService.markRead(
      req.user?.userId ?? req.user?.sub,
      conversationId,
    );
  }
}
