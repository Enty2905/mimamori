package com.mimamori;

import com.mimamori.common.GroqService;
import com.mimamori.conversation.rag.RagClient;
import com.mimamori.conversation.rag.RagContext;
import com.mimamori.conversation.rag.RagRequest;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import reactor.core.publisher.Flux;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class CompanionReplyTest {
    @Test
    void streamingPromptIncludesRecentConversationAndRetrievedInstructions() {
        var question = "Mất mạng thì tôi có xác nhận uống thuốc được không?";
        var context = new JsonMapper().readValue(Path.of("../docs/api/rag-context-example.json").toFile(), RagContext.class);
        var rag = mock(RagClient.class);
        when(rag.retrieve(RagRequest.of(question, "vi"))).thenReturn(context);
        var model = mock(ChatModel.class, CALLS_REAL_METHODS);
        var beans = new DefaultListableBeanFactory();
        beans.registerSingleton("chatModel", model);
        var companion = new GroqService(beans.getBeanProvider(ChatModel.class), rag);
        var expected = "Cháu nghe cụ ạ.";
        doReturn(Flux.just(new ChatResponse(List.of(new Generation(new AssistantMessage(expected))))))
                .when(model).stream(any(Prompt.class));

        var history = List.of(Map.of("role", "user", "content", "Tôi muốn hỏi về ứng dụng."),
                Map.of("role", "assistant", "content", "Cụ muốn hỏi điều gì ạ?"));
        assertEquals(expected, companion.generateCompanionReply(question, "", history));
        var captured = ArgumentCaptor.forClass(Prompt.class);
        verify(model).stream(captured.capture());
        var prompt = captured.getValue();
        assertTrue(prompt.getSystemMessage().getText().contains(context.chunks().getFirst().text()));
        assertEquals(List.of(history.getFirst().get("content"), history.getLast().get("content"), question),
                prompt.getInstructions().stream().skip(1).map(Message::getText).toList());
    }
}
